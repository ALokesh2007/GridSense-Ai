"""Real HTTP + EventSource: database mutation reaches the page without reload."""
import re
from playwright.sync_api import sync_playwright, expect
from browser_env import BASE, screenshot_path

with sync_playwright() as p:
    browser=p.chromium.launch(channel='msedge', headless=True)
    context=browser.new_context(viewport={'width':1440,'height':1000})
    page=context.new_page()
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(BASE + '/')
    desk=page.locator('#live-case')
    desk.get_by_label('Demo username').fill('manager')
    desk.get_by_label('Password').fill('grid-sense-local')
    desk.get_by_role('button',name='Sign in to load case').click()
    live=page.get_by_role('region',name='Live agent data flow')
    live.get_by_role('button',name='Open live F-12 case').click()
    expect(live.get_by_role('status')).to_contain_text('review_required',timeout=120000)
    expect(live.get_by_role('status')).to_contain_text('Live stream connected')
    expect(live.get_by_role('list',name='Agent event timeline')).to_contain_text('agent.reconciled',timeout=30000)
    before=live.get_by_role('status').inner_text()
    generation=int(re.search(r'generation (\d+)',before).group(1))
    live.get_by_label('Live complaint description').fill('Live browser evaluation of evening voltage near market')
    live.get_by_role('button',name='Save complaint evidence').click()
    expect(live.get_by_role('status')).to_contain_text(f'generation {generation+1}',timeout=120000)
    expect(live.get_by_role('status')).to_contain_text('review_required',timeout=120000)
    expect(live.get_by_role('list',name='Agent event timeline')).to_contain_text('run.completed')
    live.locator('input[type="file"]').set_input_files({'name':'pipeline-evidence.txt','mimeType':'text/plain','buffer':b'F-12 low voltage complaints: field inspection evidence and escalation require staff review.'})
    expect(live.get_by_role('status')).to_contain_text(f'generation {generation+2}',timeout=120000)
    expect(live.get_by_role('status')).to_contain_text('review_required',timeout=120000)
    expect(live.get_by_text('pipeline-evidence.txt',exact=False).last).to_be_visible(timeout=30000)
    live.screenshot(path=screenshot_path('live-agent-flow.png'))
    assert not errors,errors
    print('PASS: authenticated SSE delivered actual agent/tool/RAG events; frontend complaint and RAG upload each caused a new visible generation without page reload')
    browser.close()
