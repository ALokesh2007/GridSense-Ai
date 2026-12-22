"""Isolated legacy navigation check; API rejection must not log a synthetic preview out."""
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
with sync_playwright() as p:
    browser=p.chromium.launch(channel='msedge',headless=True)
    page=browser.new_page(viewport={'width':1440,'height':1000})
    errors=[];page.on('pageerror',lambda error:errors.append(str(error)))
    page.route('**/api/**',lambda route:route.fulfill(status=401,json={'detail':'Isolated browser navigation check'}))
    page.goto('http://127.0.0.1:5173/legacy.html')
    page.get_by_role('button',name='Return to synthetic demo').click()
    checked=0
    for role in ['admin','manager','engineer','support','technician','consumer']:
        page.get_by_label('Demo role').select_option(role)
        nav=page.get_by_role('navigation',name='Main navigation')
        names=nav.get_by_role('button').all_text_contents()
        for name in names:
            nav.get_by_role('button',name=name.strip(),exact=True).click()
            expect(page.locator('main')).to_be_visible()
            assert page.locator('main').inner_text().strip(),(role,name)
            checked+=1
        print(role,'pages rendered:',len(names),flush=True)
    assert not errors,errors
    page.screenshot(path=str(Path(__file__).resolve().parents[2]/'runtime'/'integrated-legacy.png'))
    print('PASS:',checked,'legacy role pages rendered; no browser runtime errors')
    browser.close()
