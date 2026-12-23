"""A specific saved complaint opens its real field-follow-up page."""
from playwright.sync_api import sync_playwright,expect
from browser_env import BASE

with sync_playwright() as playwright:
    browser=playwright.chromium.launch(channel='msedge',headless=True)
    context=browser.new_context()
    response=context.request.post(BASE+'/api/auth/login',data={'username':'manager','password':'grid-sense-local'})
    assert response.status==200
    csrf=next(cookie['value'] for cookie in context.cookies() if cookie['name']=='gridsense_csrf')
    response=context.request.post(BASE+'/api/complaints',headers={'X-CSRF-Token':csrf},data={'type':'Low voltage','location':'Village A','description':'Desktop handoff check for Village 1, Lane 2'})
    assert response.status==200
    reference=response.json()['id']
    page=context.new_page()
    page.goto(BASE+'/?complaint='+reference+'#service-desk')
    expect(page.locator('.sd-detail')).to_contain_text(reference,timeout=30000)
    expect(page.locator('.sd-detail')).to_contain_text('Village 1')
    print('PASS: saved complaint deep link opens the matching authorised service-desk record')
    browser.close()
