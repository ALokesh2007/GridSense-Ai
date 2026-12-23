"""Email-code UI contract using mocks: no real verification email is sent."""
from playwright.sync_api import sync_playwright,expect
from browser_env import BASE

with sync_playwright() as playwright:
    browser=playwright.chromium.launch(channel='msedge',headless=True)
    page=browser.new_page()
    state={'verified':False,'private_reads':0,'hold_next':False}
    delayed=[]
    def api(route):
        path=route.request.url.split('/api/',1)[1]
        if path=='auth/options':
            route.fulfill(json={'registration_enabled':True,'email_verification':True,'demo_accounts':[],'demo_password':None})
        elif path=='auth/me':
            if state['hold_next']:
                state['hold_next']=False
                delayed.append(route)
                return
            route.fulfill(status=200 if state['verified'] else 401,json={'id':'USR-qa','role':'manager'} if state['verified'] else {'detail':'Authenticated server session required'})
        elif path=='auth/login':
            route.fulfill(json={'verification_required':True,'challenge_id':'x'*43,'masked_email':'q***@example.com','expires_in':600})
        elif path=='auth/verify-email':
            correct=route.request.post_data_json['code']=='123456'
            state['verified']=correct
            route.fulfill(status=200 if correct else 400,json={'status':'verified'} if correct else {'detail':'Verification code is invalid'})
        else:
            state['private_reads']+=1
            route.fulfill(json={'items':[]})
    page.route('**/api/**',api)
    page.goto(BASE+'/#investigate')
    page.get_by_label('Username',exact=True).fill('manager')
    page.get_by_label('Password',exact=True).fill('test-password')
    page.get_by_role('button',name='Sign in',exact=True).click()
    expect(page.get_by_role('form',name='Verify your email')).to_be_visible()
    assert state['private_reads']==0
    expect(page.get_by_role('button',name='Open investigation',exact=True)).to_have_count(0)
    state['hold_next']=True
    with page.expect_request('**/api/auth/me'):
        page.evaluate("window.dispatchEvent(new Event('gridsense-session-changed'))")
    page.wait_for_timeout(100)
    assert delayed
    page.get_by_label('Verification code').fill('000000')
    page.get_by_role('button',name='Verify email and sign in',exact=True).click()
    expect(page.get_by_role('alert')).to_contain_text('Verification code is invalid')
    assert state['private_reads']==0
    page.get_by_label('Verification code').fill('123456')
    page.get_by_role('button',name='Verify email and sign in',exact=True).click()
    expect(page.get_by_role('button',name='Open investigation',exact=True)).to_be_visible()
    delayed.pop().fulfill(status=401,json={'detail':'Older anonymous session check'})
    expect(page.get_by_role('button',name='Open investigation',exact=True)).to_be_visible()
    assert state['verified']
    print('PASS: email-code challenge, invalid code, no private reads before verification, and late anonymous response cannot undo sign-in; no real email sent')
    browser.close()
