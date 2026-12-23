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
    expect(home.get_by_role('heading', name='F-12 evidence desk')).to_be_visible()
    print('previous dashboard and evidence desk visible; operational records require authentication')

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
            page.get_by_role('button',name='Task checks',exact=True).click()
            dialog=page.get_by_role('dialog',name='Assigned task checks')
            expect(dialog.get_by_role('heading',name='Choose an assigned task')).to_be_visible()
        if username in {'engineer','support'}:
            label='Case checks' if username=='engineer' else 'Check a complaint'
            page.get_by_role('button',name=label,exact=True).first.click()
            dialog=page.get_by_role('dialog',name='Case checks' if username=='engineer' else 'Complaint checks')
            dialog.get_by_role('button',name='Check load risk' if username=='engineer' else 'Find related complaints',exact=False).click()
            expect(dialog.get_by_label('Investigation findings')).to_be_visible(timeout=120000)
            expect(dialog.get_by_label('Investigation findings')).to_contain_text('Evidence and sources')
        if username=='consumer':
            page.get_by_role('button',name='My service actions',exact=True).click()
            dialog=page.get_by_role('dialog',name='My service actions')
            expect(dialog.get_by_role('button',name='Report a supply problem')).to_be_visible()
            dialog.get_by_role('button',name='Report a supply problem').click()
            expect(dialog).to_have_count(0)
        print(suffix, 'authenticated database workspace visible')
        context.close()

    assert not errors, errors
    print('PASS: all five role dashboards remain reachable from the connected case desk')
    browser.close()
