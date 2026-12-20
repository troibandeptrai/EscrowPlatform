import json, os, sys
from playwright.sync_api import sync_playwright, expect

data = json.load(sys.stdin)
root = data["root"]
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"), headless=not data["demo"])
    def open_room(index, width):
        ctx = browser.new_context(viewport={"width": width, "height": 780})
        ctx.add_cookies([dict(name="escrow_session", value=data["cookies"][index], url=root, httpOnly=True)])
        page = ctx.new_page()
        page.on("pageerror", lambda error: print("Page error", error))
        page.route(root+"/chat-test", lambda r: r.fulfill(content_type="text/html",body='<meta charset="utf-8"><style>'+data["css"]+'</style><div id="root"></div><script src="/chat-test.js"></script>'))
        page.route(root+"/chat-test.js", lambda r: r.fulfill(content_type="application/javascript",body=data["js"]))
        page.goto(root+"/chat-test")
        if not data["demo"]:
            expect(page.get_by_text("Xem tin trước")).to_be_visible()
        return page

    if data["demo"]:
        import time
        a=open_room(0,650)
        b=open_room(1,650)
        for tab,title in [(a,"Người mua"),(b,"Người bán")]:
            tab.evaluate("title=>document.title=title", title)
        print("Demo: two isolated windows. Close both to stop. Expires in 30 minutes.",flush=True)
        deadline=time.monotonic()+1800
        while browser.is_connected() and time.monotonic()<deadline:
            pages=[page for page in [a,b] if not page.is_closed()]
            if not pages:
                break
            try:
                pages[0].wait_for_timeout(500)
            except Exception:
                if not pages[0].is_closed():
                    raise
        browser.close()
        sys.exit(0)
    buyer=open_room(0,1280)
    seller=open_room(1,375)
    expect(buyer.get_by_text("Bên kia đang trực tuyến")).to_be_visible()
    seller.get_by_text("Xem tin trước").click()
    expect(seller.get_by_text("Đã tạo phòng",exact=False)).to_have_count(1)
    seller.locator("summary").click()
    seller.get_by_text("Bật email mẫu",exact=True).click()
    expect(seller.get_by_text("Tắt email mẫu",exact=True)).to_be_visible()
    feed=seller.get_by_role("log")
    feed.evaluate("el=>el.scrollTop=0")
    seller.wait_for_timeout(200)
    text="Xin chào <b>an toàn</b>"
    box=buyer.get_by_role("textbox")
    box.fill(text)
    box.press("Enter")
    expect(seller.get_by_text(text,exact=True)).to_have_count(1)
    expect(buyer.get_by_text("Đã nhận",exact=False)).to_be_visible()
    seller.get_by_text("tin chưa đọc",exact=False).click()
    expect(buyer.get_by_text("Đã đọc",exact=False)).to_be_visible()
    expect(seller.get_by_text("Thư mẫu gần nhất",exact=False)).to_be_visible()
    assert seller.evaluate('document.body.scrollWidth <= window.innerWidth')
    seller.context.set_offline(True)
    box.fill("Tin khi mất mạng")
    box.press("Enter")
    expect(buyer.get_by_text("Tin khi mất mạng",exact=True)).to_have_count(1)
    seller.context.set_offline(False)
    expect(seller.get_by_text("Tin khi mất mạng",exact=True)).to_have_count(1, timeout=13000)
    def lose_response(route):
        route.fetch()
        route.abort()
    buyer.route("**/messages",lose_response,times=1)
    box.fill("Thử lại một lần")
    box.press("Enter")
    expect(buyer.get_by_role("alert")).to_be_visible()
    box.press("Enter")
    expect(box).to_have_value("")
    seller.reload()
    expect(seller.get_by_text("Thử lại một lần",exact=True)).to_have_count(1)
    tab=buyer.context.new_page()
    tab.route(root+"/chat-test", lambda r: r.fulfill(content_type="text/html",body='<meta charset="utf-8"><style>'+data["css"]+'</style><div id="root"></div><script src="/chat-test.js"></script>'))
    tab.route(root+"/chat-test.js", lambda r: r.fulfill(content_type="application/javascript",body=data["js"]))
    tab.goto(root+"/chat-test")
    expect(tab.get_by_text(text,exact=True)).to_have_count(1)
    seller.get_by_role("textbox").fill("Đồng bộ nhiều tab")
    seller.get_by_role("textbox").press("Enter")
    for t in [tab,buyer]:
        expect(t.get_by_text("Đồng bộ nhiều tab",exact=True)).to_have_count(1)
    browser.close()
    print("PASS FE5 browser 1280/375: presence, paging, plain text, receipts, offline catch-up, lost response and reload")
