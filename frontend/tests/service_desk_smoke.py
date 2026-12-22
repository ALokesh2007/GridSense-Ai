"""Real browser test of the supplied workbook and completion evidence journey."""
from pathlib import Path
from io import BytesIO
import re

from PIL import Image
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[2]
expect.set_options(timeout=120000)

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(channel='msedge', headless=True)
    errors = []

    def login(role):
        context = browser.new_context(viewport={'width':1440,'height':1000})
        page = context.new_page()
        page.set_default_timeout(120000)
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto('http://127.0.0.1:5173/')
        page.get_by_role('navigation',name='GridSense workspace').get_by_role('link',name='Service desk').click()
        gate = page.get_by_role('heading',name='Server sign-in required').locator('..')
        gate.get_by_label('Username', exact=True).fill(role)
        gate.get_by_label('Password', exact=True).fill('grid-sense-local')
        gate.get_by_role('button', name='Sign in', exact=True).click()
        desk = page.locator('.service-desk')
        expect(desk).to_be_visible()
        return page, desk

    customer, intake = login('consumer')
    intake.get_by_role('button',name='Use assigned sample service').click()
    intake.get_by_label('Your message',exact=True).fill('Browser journey check: low voltage at the sample locality after sunset.')
    intake.get_by_role('button',name='Prepare complaint draft',exact=True).click()
    expect(intake.get_by_role('button',name='Confirm and submit complaint')).to_be_visible()
    intake.get_by_role('button',name='Confirm and submit complaint').click()
    detail = intake.locator('.sd-detail')
    expect(detail).to_be_visible()
    reference = re.search(r'C-\d+', detail.locator('.sd-eyebrow').inner_text()).group()
    print('CREATED',reference,flush=True)

    engineer, desk = login('engineer')
    desk.get_by_role('button',name=re.compile(reference+' ·')).click()
    desk.get_by_role('button',name='Prepare RAG recommendation').click()
    expect(desk.locator('.sd-detail h3')).to_have_text('Recommendation ready')
    print('RECOMMENDATION',flush=True)

    admin, desk = login('admin')
    desk.get_by_role('button',name=re.compile(reference+' ·')).click()
    desk.get_by_label('Technician',exact=True).select_option('USR-technician')
    desk.get_by_role('button',name='Approve field follow-up').click()
    expect(desk.locator('.sd-detail h3')).to_have_text('Field follow-up')
    print('FOLLOWUP',flush=True)

    technician, tech_desk = login('technician')
    tech_desk.get_by_role('button',name=re.compile(reference+' ·')).click()
    photo = BytesIO()
    Image.new('RGB',(320,240),(66,123,87)).save(photo,format='PNG')
    tech_desk.get_by_label('Upload completion photo',exact=False).set_input_files({'name':'sample-completion.png','mimeType':'image/png','buffer':photo.getvalue()})
    expect(tech_desk.locator('.sd-detail h3')).to_have_text('Completion evidence')
    print('PHOTO',flush=True)

    desk.get_by_role('button',name='Refresh queue').click()
    expect(desk.get_by_role('button',name='Prepare completion draft')).to_be_visible()
    desk.get_by_role('button',name='Prepare completion draft').click()
    expect(desk.locator('.sd-detail h3')).to_have_text('Draft awaiting approval')
    desk.get_by_label('Review / verification note',exact=True).fill('Synthetic browser test: administrator reviewed the sample completion evidence. No live restoration claim.')
    desk.get_by_label('I verified the completion evidence',exact=False).check()
    desk.get_by_role('button',name='Approve completion',exact=True).click()
    expect(desk.locator('.sd-detail h3')).to_have_text('Completion approved')
    print('APPROVED',flush=True)

    desk.get_by_role('button',name='Area distribution & forecasts').click()
    desk.get_by_role('button',name=re.compile('City_01')).first.click()
    desk.get_by_label('Forecast asset').select_option('F-01')
    desk.get_by_role('button',name='Calculate forecast').click()
    expect(desk.get_by_role('img',name=re.compile('30-day daily peak forecast'))).to_be_visible()
    desk.screenshot(path=str(ROOT/'runtime/service-desk-desktop.png'))
    admin.set_viewport_size({'width':390,'height':844})
    assert admin.evaluate('document.documentElement.scrollWidth<=window.innerWidth'), 'Mobile overflow'
    desk.screenshot(path=str(ROOT/'runtime/service-desk-mobile.png'))
    intake.get_by_role('button',name='Refresh queue').click()
    expect(intake.locator('.sd-detail h3')).to_have_text('Completion approved')
    expect(intake.get_by_text('RAG recommendation & cited evidence')).to_have_count(0)
    assert not errors,errors
    print('PASSED: customer, engineer, admin, technician, protected photo, completion draft, area forecast and mobile layout',flush=True)
    browser.close()
