"""Real local browser flow. Requires start-backend.ps1 and Vite, no route mocks."""
from playwright.sync_api import sync_playwright, expect
import re
from browser_env import BASE, screenshot_path
expect.set_options(timeout=120000)

with sync_playwright() as p:
    browser = p.chromium.launch(channel='msedge', headless=True)
    page = browser.new_page(viewport={'width':1440,'height':1000})
    page.set_default_timeout(120000)
    errors=[]
    page.on('pageerror', lambda e: errors.append(str(e)))
    for role, module, heading in [
        ('admin','System & audit','System & audit'),
        ('engineer','Network & forecast','Network & forecast'),
        ('support','Complaints','Complaint intelligence'),
        ('technician','Field operations','My inspection workspace'),
        ('manager','Review queue','Authorised review queue'),
        ('consumer','Complaints','My complaints'),
    ]:
        page.goto(BASE + '/legacy.html')
        page.get_by_label('Username', exact=True).fill(role)
        page.get_by_label('Password', exact=True).fill('grid-sense-local')
        page.get_by_role('button',name='Sign in',exact=True).click()
        expect(page.get_by_text('Authorised session',exact=True).first).to_be_visible()
        page.get_by_role('navigation').get_by_role('button',name=module,exact=True).click()
        if role == 'engineer':
            expect(page.get_by_role('heading',name='F-12',exact=False)).to_be_visible()
            page.get_by_role('button',name='Calculate scenario').click()
            expect(page.get_by_text('HIGH scenario risk',exact=True)).to_be_visible()
        if role == 'manager':
            page.get_by_role('navigation').get_by_role('button',name='F-12 case center',exact=True).click()
            expect(page.get_by_role('heading',name='F-12 case center',exact=True)).to_be_visible()
            expect(page.get_by_text('Mapped report groups',exact=True)).to_be_visible()
            expect(page.get_by_text('Village A',exact=True).first).to_be_visible()
            expect(page.get_by_text('Village B',exact=True).first).to_be_visible()
            expect(page.get_by_text('C-127',exact=False).first).to_be_visible()
            expect(page.get_by_text('Staff review gates and policy',exact=True)).to_be_visible()
            page.get_by_role('navigation').get_by_role('button',name='Field operations',exact=True).click()
            expect(page.get_by_text('Inspection and crew review plan',exact=True)).to_be_visible()
            expect(page.get_by_text('CREW-',exact=False).first).to_be_visible()
            page.get_by_role('navigation').get_by_role('button',name='AI evidence assistant',exact=True).click()
            page.get_by_label('Your question',exact=True).fill('F-12 forecast complaints and field evidence')
            page.get_by_role('button',name='Ask assistant',exact=True).click()
            expect(page.get_by_text('Central RAG response',exact=True)).to_be_visible()
            expect(page.get_by_text('Agent handoffs and shared evidence',exact=True)).to_be_visible()
            expect(page.get_by_text('Cross-agent findings',exact=True)).to_be_visible()
            expect(page.get_by_text('F-12 case decision path',exact=True)).to_be_visible()
            expect(page.get_by_text('Village A / T-04:',exact=False).first).to_be_visible()
            expect(page.get_by_text('Village B / T-03:',exact=False).first).to_be_visible()
            expect(page.get_by_text('C-127',exact=False).first).to_be_visible()
        if role == 'support':
            page.get_by_role('button',name='Prepare cautious draft').click()
            expect(page.get_by_text('Draft sources:',exact=False)).to_be_visible()
            page.get_by_label('Draft language').select_option('te')
            page.get_by_role('button',name='Prepare cautious draft').click()
            expect(page.get_by_label('Draft text')).to_have_value(re.compile('నిర్ధారించబడలేదు'))
        page.screenshot(path=screenshot_path(role+'.png'),full_page=True)
        page.get_by_role('button',name='Sign out',exact=True).click()
        expect(page.get_by_label('Username',exact=True)).to_be_visible()
        print(role, 'connected flow passed')
    assert not errors, errors
    browser.close()
