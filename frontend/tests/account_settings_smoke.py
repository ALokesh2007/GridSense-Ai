from browser_env import BASE
"""Settings confirmation UI, using mocked account APIs so no real account is deleted."""
from playwright.sync_api import sync_playwright, expect
import json

with sync_playwright() as p:
    browser=p.chromium.launch(channel='msedge',headless=True)
    page=browser.new_page(viewport={'width':1280,'height':900})
    deleted=[]
    page.route('**/api/auth/me',lambda route:route.fulfill(json={'id':'USR-settings-test','username':'settings-test','masked_name':'T***','role':'admin','status':'active'}))
    page.route('**/api/workspace',lambda route:route.fulfill(json={'modules':[[] for _ in range(14)],'versions':{},'source':'browser fixture','updated_at':None}))
    def reject_delete(route):
        deleted.append(json.loads(route.request.post_data))
        route.fulfill(status=401,json={'detail':'Current password is incorrect'})
    page.route('**/api/auth/account',reject_delete)
    page.goto(BASE + '/#admin')
    page.get_by_role('button',name='Settings',exact=True).first.click()
    dialog=page.get_by_role('dialog',name='Settings',exact=True)
    expect(dialog.get_by_role('heading',name='Delete account',exact=True)).to_be_visible()
    dialog.get_by_role('button',name='Delete my account',exact=True).click()
    final=dialog.get_by_role('button',name='Permanently delete my account')
    expect(final).to_be_disabled()
    dialog.get_by_label('Current password').fill('test-password')
    dialog.get_by_label('Type DELETE to confirm').fill('delete')
    expect(final).to_be_disabled()
    dialog.get_by_role('button',name='Cancel deletion').click()
    assert not deleted
    dialog.get_by_role('button',name='Delete my account',exact=True).click()
    expect(dialog.get_by_label('Current password')).to_have_value('')
    dialog.get_by_label('Current password').fill('wrong-password')
    dialog.get_by_label('Type DELETE to confirm').fill('DELETE')
    final.click()
    expect(dialog.get_by_role('alert')).to_have_text('Current password is incorrect')
    expect(dialog.get_by_label('Current password')).to_have_value('')
    assert deleted==[{'password':'wrong-password','confirmation':'DELETE'}]
    dialog.get_by_role('button',name='Cancel deletion').click()
    page.screenshot(path='../runtime/account-settings.png')
    print('PASS: settings deletion option, confirmation gate, cancellation, and backend error handling; no actual account deleted')
    browser.close()
