"""Check the exact supplied React entry and the route to authenticated GridSense."""
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(channel='msedge', headless=True)
    page = browser.new_page(viewport={'width': 1440, 'height': 900})
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    for suffix in ('', '#manager', '#engineer', '#support', '#field', '#consumer'):
        page.goto('http://127.0.0.1:5173/' + suffix)
        expect(page.locator('h1:visible').first).to_be_visible(timeout=30000)
        expect(page.get_by_role('link', name='Full workspace')).to_be_visible()
        print(suffix or 'home', 'visible')
    page.get_by_role('link', name='Full workspace').click()
    expect(page.get_by_role('heading', name='Sign in to your utility')).to_be_visible()
    assert page.url.endswith('/connected.html')
    page.goto('http://127.0.0.1:5173/#live-case')
    case = page.locator('#live-case')
    expect(case.get_by_role('heading', name='F-12 evidence desk')).to_be_visible()
    case.get_by_label('Demo username').fill('manager')
    case.get_by_label('Password').fill('grid-sense-local')
    case.get_by_role('button', name='Sign in to load case').click()
    case.get_by_role('button', name='Run three-agent F-12 case').click()
    expect(case.get_by_text('108%', exact=True)).to_be_visible(timeout=120000)
    expect(case.get_by_text('C-127', exact=False)).to_be_visible()
    expect(case.get_by_text('OPS-001', exact=False)).to_be_visible()
    for source in ('LIMIT-001', 'ESC-001', 'OUT-001', 'COMMS-001'):
        expect(case.get_by_text(source, exact=False)).to_be_visible()
    case.screenshot(path='../runtime/supplied-case.png')
    print('authenticated three-agent case visible')
    assert not errors, errors
    engineer = browser.new_page()
    engineer.goto('http://127.0.0.1:5173/#live-case')
    restricted = engineer.locator('#live-case')
    restricted.get_by_label('Demo username').fill('engineer')
    restricted.get_by_label('Password').fill('grid-sense-local')
    restricted.get_by_role('button', name='Sign in to load case').click()
    expect(restricted.get_by_text('A manager or administrator session is required')).to_be_visible()
    assert restricted.get_by_role('button', name='Run three-agent F-12 case').count() == 0
    engineer.close()
    browser.close()
