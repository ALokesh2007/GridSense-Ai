"""Exercise supplied role pages against the authenticated SQLite backend."""
from playwright.sync_api import sync_playwright, expect

BASE = 'http://127.0.0.1:5173/'
ROLES = [('#manager', 'manager'), ('#engineer', 'engineer'),
         ('#support', 'support'), ('#field', 'technician'), ('#consumer', 'consumer')]

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(channel='msedge', headless=True)
    errors = []
    home = browser.new_page(viewport={'width': 1440, 'height': 900})
    home.on('pageerror', lambda error: errors.append(str(error)))
    home.goto(BASE)
    expect(home.get_by_role('navigation', name='GridSense workspace').get_by_role('link', name='Service desk')).to_be_visible()
    expect(home.locator('#live-case').get_by_role('heading', name='F-12 evidence desk')).to_be_visible()
    print('public illustrative overview visible')

    for suffix, username in ROLES:
        context = browser.new_context(viewport={'width': 1440, 'height': 900})
        page = context.new_page()
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(BASE + suffix)
        gate = page.get_by_role('heading', name='Server sign-in required')
        expect(gate).to_be_visible(timeout=30000)
        gate_panel = gate.locator('..')
        gate_panel.get_by_label('Username').fill(username)
        gate_panel.get_by_label('Password').fill('grid-sense-local')
        gate_panel.get_by_role('button', name='Sign in', exact=True).click()
        expect(gate).to_have_count(0, timeout=30000)
        expect(page.locator('h1:visible').first).to_be_visible()
        assert not page.locator('h1:visible').first.inner_text().startswith('Server sign-in')
        if username == 'technician':
            page.get_by_label('Search assigned work').fill('INS-829')
            expect(page.locator('#field-search').get_by_text('INS-829')).to_be_visible()
        print(suffix, 'authenticated database workspace visible')
        context.close()

    case = home.locator('#live-case')
    case.get_by_label('Demo username').fill('manager')
    case.get_by_label('Password').fill('grid-sense-local')
    case.get_by_role('button', name='Sign in to load case').click()
    case.get_by_role('button', name='Run three-agent F-12 case').click()
    expect(case.get_by_text('108%', exact=True)).to_be_visible(timeout=120000)
    expect(case.get_by_text('C-127', exact=False)).to_be_visible()
    for source in ('OPS-001', 'LIMIT-001', 'ESC-001', 'OUT-001', 'COMMS-001'):
        expect(case.get_by_text(source, exact=False)).to_be_visible()
    print('authenticated three-agent evidence visible')
    assert not errors, errors
    browser.close()
