"""Exercise supplied role pages against the authenticated SQLite backend."""
from playwright.sync_api import sync_playwright, expect
from browser_env import BASE

ROLES = [('#manager', 'manager'), ('#engineer', 'engineer'),
         ('#support', 'support'), ('#field', 'technician'), ('#consumer', 'consumer')]

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(channel='msedge', headless=True)
    errors = []
    home = browser.new_page(viewport={'width': 1440, 'height': 900})
    home.on('pageerror', lambda error: errors.append(str(error)))
    home.goto(BASE + '/')
    expect(home.get_by_role('navigation', name='GridSense workspace').get_by_role('link', name='Service desk')).to_be_visible()
    expect(home.locator('#live-case').get_by_role('heading', name='F-12 evidence desk')).to_be_visible()
    print('public illustrative overview visible')

    for suffix, username in ROLES:
        context = browser.new_context(viewport={'width': 1440, 'height': 900})
        page = context.new_page()
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(BASE + '/' + suffix)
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
    case.get_by_role('button', name='Run combined F-12 case').click()
    expect(case.get_by_text('108%', exact=True)).to_be_visible(timeout=120000)
    expect(case.get_by_text('Other feeder kept separate:', exact=False)).to_contain_text('C-127')
    for source in ('OPS-001', 'LIMIT-001', 'ESC-001', 'OUT-001', 'COMMS-001'):
        expect(case.locator('li:visible').filter(has_text=source).first).to_be_visible()
    expect(case.get_by_role('region', name='Synthetic weather prediction')).to_be_visible()
    print('authenticated two-agent evidence and weather visible')
    question = case.get_by_label('Electricity problem')
    for example, label in [
        ('Predict the next 24-hour demand and weather for feeder F-12.', 'A1 Demand and Network Risk'),
        ('Why are consumers in these two villages reporting low voltage?', 'A2 Consumer and Field'),
    ]:
        question.fill(example)
        case.get_by_role('button', name='Investigate').click()
        expect(case.get_by_role('status')).to_contain_text(label, timeout=30000)
        expect(case.get_by_role('button', name='Investigate')).to_be_enabled(timeout=30000)
        assert ('A2 Consumer and Field' if label.startswith('A1') else 'A1 Demand and Network Risk') not in case.get_by_role('status').inner_text()
    assert not errors, errors
    browser.close()
