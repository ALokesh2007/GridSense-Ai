"""Exercise the admin forecast conversation against the running TSX and API."""
import os
import re
from time import perf_counter

from playwright.sync_api import expect, sync_playwright

from browser_env import BASE, screenshot_path


def sign_in(page, role):
    panel = page.get_by_role('heading', name='Server sign-in required').locator('..')
    panel.get_by_label('Username', exact=True).fill(role)
    panel.get_by_label('Password', exact=True).fill('grid-sense-local')
    panel.get_by_role('button', name='Sign in', exact=True).click()


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(channel='msedge', headless=True)
    page = browser.new_page(viewport={'width': 1440, 'height': 1000})
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(BASE + '/#admin')
    expect(page.get_by_role('heading', name='Server sign-in required')).to_be_visible()
    chat = page.get_by_role('region', name='AI load forecast')
    expect(chat).to_have_count(0)
    sign_in(page, 'admin')
    expect(chat).to_be_visible(timeout=20000)
    question = chat.get_by_role('textbox', name='Ask about load or risk')

    def ask(text, heading):
        question.fill(text)
        start = perf_counter()
        chat.get_by_role('button', name='Send').click()
        result = chat.get_by_role('article').last
        expect(result.get_by_role('heading', name=heading)).to_be_visible(timeout=75000)
        print(f'{heading}: {perf_counter() - start:.2f}s')
        return result

    workbook = page.request.get(BASE + '/api/datasets/workbook').json()
    if workbook.get('active'):
        expect(chat.get_by_label('Forecast dataset')).to_have_value('workbook')
        expect(chat.get_by_label('Workbook asset')).to_be_visible()
        result = ask('When will load peak on T-00?', 'workbook:T-00 load and risk outlook')
        expect(result.locator('p').filter(has_text=workbook['source'])).to_be_visible()
        expect(result.get_by_text('Expected peak day')).to_have_count(3)
        expect(result.get_by_text('Capacity unverified', exact=True)).to_have_count(3)
        expect(chat.get_by_label('Workbook asset')).to_have_value('T-00')
        if os.getenv('GRIDSENSE_SMOKE_REQUIRE_LLM') == '1':
            expect(result.get_by_text(re.compile('^(Gemini|Groq|OpenRouter) response$'))).to_be_visible()
        result = ask('When is it expected to peak?', 'workbook:T-00 load and risk outlook')
        expect(result.get_by_text('Expected peak day')).to_have_count(3)
        print('PASS: workbook default, named dataset, transformer guard, and asset follow-up')

    chat.get_by_label('Forecast dataset').select_option('sample')
    result = ask('Predict F-12 load for 24 hours, 7 days and 30 days', 'F-12 load and risk outlook')
    for window in ('24 hours', '7 days', '30 days'):
        card = result.get_by_role('region', name=window, exact=True)
        expect(card.get_by_text('1,080 kVA', exact=True)).to_be_visible()
        expect(card.get_by_text('High risk', exact=True)).to_be_visible()
        expect(card.get_by_text('Expected peak hour')).to_be_visible()
        expect(card.get_by_text('First projected at or above limit', exact=False)).to_be_visible()
    result.get_by_text('Forecast sources and citations', exact=True).click()
    expect(result.get_by_text('ps03-synthetic-v1:history:F-12', exact=True)).to_be_visible()
    page.screenshot(path=screenshot_path('admin-forecast.png'))

    page.set_viewport_size({'width': 390, 'height': 844})
    assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
    assert not errors, errors
    page.close()

    page = browser.new_page()
    page.goto(BASE + '/#admin')
    sign_in(page, 'manager')
    expect(page.get_by_text('This page requires admin access.', exact=False)).to_be_visible()
    expect(page.get_by_role('region', name='AI load forecast')).to_have_count(0)
    print('PASS: admin sign-in, three forecasts and alerts, citations, mobile width and manager access gate')
    browser.close()
