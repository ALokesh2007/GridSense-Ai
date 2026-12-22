"""Optional browser smoke suite. Requires Python Playwright, Chromium, Vite and AI backend."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

base = os.getenv("GRIDSENSE_FRONTEND_URL", "http://127.0.0.1:5173/legacy.html")
report = Path(os.getenv("GRIDSENSE_SMOKE_REPORT", "/tmp/gridsense-smoke"))
report.mkdir(parents=True, exist_ok=True)

def role(page, name):
    page.get_by_label("Demo role").select_option(name)

def navigate(page, name):
    page.get_by_role("navigation", name="Main navigation").get_by_role("button", name=name, exact=True).click()

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH", "/usr/bin/chromium"), args=["--no-sandbox"])
    page = browser.new_page(viewport={"width": 1440, "height": 1000})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(base)
    page.get_by_role("button", name="Return to synthetic demo").click()
    expect(page.get_by_role("heading", name="Operations overview")).to_be_visible()
    expect(page.get_by_text("108%", exact=True).first).to_be_visible()
    page.screenshot(path=report/"manager.png", full_page=True)
    navigate(page, "Review queue")
    page.get_by_role("button", name="Preview approval").click()
    expect(page.get_by_text("Demonstration only. No approval or field dispatch was performed.")).to_be_visible()
    role(page, "engineer")
    expect(page.get_by_role("heading",name="Network overview")).to_be_visible()
    navigate(page, "Network & forecast")
    expect(page.get_by_text("Rated 1,000 kVA",exact=True)).to_be_visible(timeout=120000)
    expect(page.get_by_role("heading",name="Forecast vs rated capacity")).to_be_visible()
    page.get_by_role("button",name="7d",exact=True).click()
    expect(page.get_by_text("Forecast capacity ratio:")).to_be_visible()
    page.get_by_role("button",name="30d",exact=True).click()
    expect(page.get_by_text("Forecast capacity ratio:")).to_be_visible()
    page.get_by_role("button",name="24h",exact=True).click()
    page.get_by_label("Demand change").fill("10")
    page.get_by_role("button",name="Run read-only scenario").click()
    expect(page.get_by_text("action performed: false")).to_be_visible(timeout=120000)
    page.screenshot(path=report/"engineer.png",full_page=True)
    role(page,"support")
    navigate(page,"Complaints")
    expect(page.get_by_text("Keep separate",exact=True)).to_be_visible()
    expect(page.get_by_text("Review candidate",exact=True)).to_be_visible()
    expect(page.get_by_text("Conflicting field note",exact=True)).to_be_visible()
    page.get_by_role("button",name="Prepare escalation draft").click()
    expect(page.get_by_text("Draft prepared locally. No field request or communication sent.")).to_be_visible()
    page.screenshot(path=report/"support.png",full_page=True)
    role(page,"technician")
    navigate(page,"Field operations")
    page.get_by_label("Field observation").fill("Synthetic observation: verify transformer mapping.")
    page.get_by_role("button",name="Prepare field note draft").click()
    expect(page.get_by_text("Local draft only — no evidence was submitted or task status changed.")).to_be_visible()
    role(page,"admin")
    navigate(page,"System & audit")
    expect(page.get_by_text("No authorised user records supplied")).to_be_visible()
    role(page,"consumer")
    expect(page.get_by_role("navigation").get_by_role("button",name="Network & forecast")).to_have_count(0)
    navigate(page,"Complaints")
    expect(page.get_by_text("C-101",exact=True)).to_be_visible()
    expect(page.get_by_text("C-102",exact=True)).to_have_count(0)
    page.get_by_label("Location",exact=True).fill("Village A")
    page.get_by_label("Description",exact=True).fill("Synthetic low voltage observation near the market.")
    page.get_by_role("button",name="Prepare demo draft").click()
    expect(page.get_by_text("Draft prepared — not submitted")).to_be_visible()
    page.get_by_role("button",name="Sign in",exact=True).click()
    page.get_by_label("Username").fill("manager")
    page.locator('input[autocomplete="current-password"]').fill("grid-sense-local")
    page.get_by_role("button",name="Sign in",exact=True).click()
    navigate(page,"AI evidence assistant")
    page.get_by_label("Your question").fill("Compare F-12 forecast and low voltage complaints with conflicting field note.")
    page.get_by_role("button",name="Ask assistant").click()
    expect(page.get_by_role("heading",name="Central RAG response")).to_be_visible(timeout=20000)
    expect(page.get_by_role("heading",name="Retrieved evidence")).to_be_visible()
    expect(page.get_by_text("local-deterministic",exact=True)).to_be_visible()
    expect(page.get_by_text("Staff review required",exact=True).first).to_be_visible()
    expect(page.get_by_text("Conflicting evidence",exact=True)).to_be_visible()
    page.get_by_role("button",name="Search sources").click()
    page.get_by_label("Search the source library").fill("operating limit forecast")
    page.get_by_role("button",name="Search evidence").click()
    expect(page.get_by_role("heading",name="Source results")).to_be_visible(timeout=20000)
    page.get_by_role("button",name="Documents").click()
    page.locator('input[type=file]').set_input_files({"name":"synthetic-note.txt","mimeType":"text/plain","buffer":b"Demo only. Verify transformer mapping before staff approval."})
    page.get_by_role("button",name="Upload for retrieval").click()
    expect(page.get_by_role("heading",name="Ingestion response")).to_be_visible(timeout=20000)
    expect(page.get_by_text("1 chunks returned by the server; trust status: Untrusted.")).to_be_visible()
    page.get_by_role("button",name="Sign out",exact=True).click()
    with page.expect_response(lambda response: response.url.endswith("/api/auth/me")) as session:
        page.get_by_role("button",name="Use existing server session").click()
    assert session.value.status == 401
    expect(page.get_by_role("heading",name="Sign in to your utility")).to_be_visible()
    page.get_by_role("button",name="Return to synthetic demo").click()
    role(page,"manager")
    page.set_viewport_size({"width":390,"height":844})
    expect(page.get_by_role("heading",name="Operations overview")).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), "Mobile horizontal overflow"
    expect(page.get_by_role("navigation",name="Main navigation")).not_to_be_visible()
    page.screenshot(path=report/"mobile.png",full_page=True)
    page.get_by_role("button",name="Open navigation").click()
    navigate(page,"Network & forecast")
    expect(page.get_by_role("heading",name="Network & forecast",exact=True)).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), "Mobile network horizontal overflow"
    # Contract-only tests with clearly mocked operations service (not real integration).
    page.set_viewport_size({"width":1440,"height":900})
    simulated_requests = []
    def mock_operations(route):
        req = route.request
        if req.url.endswith("/api/auth/login"):
            route.fulfill(json={"ok":True},status=200)
        elif req.url.endswith("/api/auth/me"):
            route.fulfill(json={"id":"mock-user","role":"consumer","display_name":"Contract test","service_last4":"7788"})
        elif req.url.endswith("/api/complaints/mine"):
            route.fulfill(json={"items":[{"id":"TC-100","type":"Low voltage","status":"Supply restored","verification":"unverified"}]})
        elif req.url.endswith("/api/complaints") and req.method=="POST":
            simulated_requests.append(req.post_data_json)
            route.fulfill(json={"reference":"TC-101","status":"Received"},status=201)
        elif req.url.endswith("/api/auth/logout"):
            route.fulfill(status=204)
        else:
            route.fulfill(status=403,json={"detail":"Permission denied"})
    page.route("**/api/**",mock_operations)
    page.get_by_role("button",name="Sign in",exact=True).click()
    page.get_by_label("Username").fill("contract-test")
    page.locator('input[autocomplete="current-password"]').fill("synthetic-only")
    page.get_by_role("button",name="Sign in",exact=True).click()
    expect(page.get_by_role("heading",name="My electricity service")).to_be_visible()
    expect(page.get_by_label("Demo role")).to_have_count(0)
    navigate(page,"Complaints")
    expect(page.get_by_text("Unverified — confirmation required")).to_be_visible()
    page.get_by_label("Location",exact=True).fill("Test village")
    page.get_by_label("Description",exact=True).fill("Synthetic contract test observation")
    page.get_by_role("button",name="Submit complaint").click()
    expect(page.get_by_text("TC-101",exact=True)).to_be_visible()
    assert simulated_requests == [{"type":"Low voltage","location":"Test village","description":"Synthetic contract test observation"}]
    page.get_by_role("button",name="Sign out").click()
    expect(page.get_by_role("heading",name="Sign in to your utility")).to_be_visible()
    print("PASS: mock-only authenticated consumer login, own-history, restoration guard, submit reference and logout contract")
    assert not errors, errors
    print("PASS: six roles, F-12 horizons and what-if, grouping and drafts, consumer isolation, actual AI chat/retrieval/upload, missing auth state, responsive layouts, no browser runtime errors")
    browser.close()
