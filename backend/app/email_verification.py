"""EmailJS delivery and one-time sign-in challenges for the single-host app."""
import hmac
import json
import os
import secrets
from dataclasses import dataclass
from threading import Lock
from time import monotonic
from urllib.error import URLError
from urllib.request import Request, urlopen

from fastapi import HTTPException


@dataclass
class Challenge:
    username: str
    digest: bytes
    expires_at: float
    attempts: int = 0


class EmailVerification:
    CODE_TTL = 300
    SEND_COOLDOWN = 60
    MAX_ATTEMPTS = 5

    def __init__(self):
        self.enabled = os.getenv('GRID_SENSE_EMAIL_VERIFICATION') == '1'
        self.service = os.getenv('EMAILJS_SERVICE_ID', '').strip()
        self.template = os.getenv('EMAILJS_TEMPLATE_ID', '').strip()
        self.public_key = os.getenv('EMAILJS_PUBLIC_KEY', '').strip()
        self.private_key = os.getenv('EMAILJS_PRIVATE_KEY', '').strip()
        if self.enabled and not all((self.service, self.template, self.public_key, self.private_key)):
            raise RuntimeError('Email verification requires EmailJS service, template, public and private keys')
        self._lock = Lock()
        self._secret = secrets.token_bytes(32)
        self._challenges: dict[str, Challenge] = {}
        self._last_send: dict[str, float] = {}
        self._next_send = 0.0

    def _digest(self, token: str, code: str) -> bytes:
        return hmac.digest(self._secret, f'{token}:{code}'.encode(), 'sha256')

    def start(self, username: str, recipient: str) -> dict:
        token = secrets.token_urlsafe(32)
        code = f'{secrets.randbelow(1_000_000):06d}'
        with self._lock:
            now = monotonic()
            self._challenges = {key: item for key, item in self._challenges.items() if item.expires_at > now}
            self._last_send = {name: sent for name, sent in self._last_send.items() if now - sent < self.SEND_COOLDOWN}
            if username in self._last_send or now < self._next_send:
                raise HTTPException(429, 'A verification email was requested recently. Wait before trying again.')
            self._last_send[username] = now
            self._next_send = now + 1
        try:
            self._send(recipient, code)
        except (URLError, OSError):
            raise HTTPException(503, 'We could not send the verification email. Try again in one minute.') from None
        with self._lock:
            self._challenges = {key: item for key, item in self._challenges.items() if item.username != username}
            self._challenges[token] = Challenge(username, self._digest(token, code), monotonic() + self.CODE_TTL)
        local, domain = recipient.rsplit('@', 1)
        return {'verification_required': True, 'challenge_id': token,
                'masked_email': f'{local[0]}***@{domain}', 'expires_in': self.CODE_TTL}

    def consume(self, token: str, code: str) -> str | None:
        with self._lock:
            challenge = self._challenges.get(token)
            if challenge is None:
                return None
            if challenge.expires_at <= monotonic():
                self._challenges.pop(token)
                return None
            if hmac.compare_digest(challenge.digest, self._digest(token, code)):
                self._challenges.pop(token)
                return challenge.username
            challenge.attempts += 1
            if challenge.attempts >= self.MAX_ATTEMPTS:
                self._challenges.pop(token)
            return None

    def _send(self, recipient: str, code: str):
        payload = {
            'service_id': self.service,
            'template_id': self.template,
            'user_id': self.public_key,
            'accessToken': self.private_key,
            'template_params': {'to_email': recipient, 'verification_code': code, 'expires_minutes': self.CODE_TTL // 60},
        }
        request = Request('https://api.emailjs.com/api/v1.0/email/send', data=json.dumps(payload).encode(),
                          headers={'Content-Type': 'application/json'}, method='POST')
        with urlopen(request, timeout=8) as response:
            if response.status != 200:
                raise OSError('EmailJS did not accept the request')
