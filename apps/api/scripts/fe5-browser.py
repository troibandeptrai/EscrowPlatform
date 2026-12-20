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
        page.goto(root+"/chat-test#"+str(index))
        if not data["demo"] and index!=2:
            expect(page.get_by_text("Xem tin trước")).to_be_visible()
        return page

    if data["demo"]:
        import time
        a=open_room(0,650)
        b=open_room(1,650)
        c=open_room(2,1000)
        for tab,title in [(a,"Người mua"),(b,"Người bán"),(c,"Quản trị viên")]:
            tab.evaluate("title=>document.title=title", title)
        print("Demo: three isolated windows. Close all to stop. Expires in 30 minutes.",flush=True)
        deadline=time.monotonic()+1800
        while browser.is_connected() and time.monotonic()<deadline:
            pages=[page for page in [a,b,c] if not page.is_closed()]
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
    seller.locator("summary").filter(has_text="Thông báo email mẫu").click()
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
    admin=open_room(2,1100)
    expect(admin.get_by_text("Chưa có lời mời phù hợp.")).to_be_visible()
    buyer.get_by_text("Mở tranh chấp",exact=True).click()
    buyer.get_by_label("Lý do tranh chấp").fill("Cần đối chiếu mẫu")
    buyer.get_by_text("Xác nhận mở tranh chấp").click()
    expect(seller.get_by_text("Đã báo quản trị viên",exact=True)).to_be_visible(timeout=9000)
    for page in [buyer,seller]:
        expect(page.get_by_role("textbox")).to_have_count(1)
        expect(page.get_by_text("Gửi đề xuất",exact=True)).to_have_count(0)
    expect(seller.get_by_text("Rút yêu cầu tranh chấp",exact=True)).to_have_count(0)
    admin.get_by_text("Vào quan sát",exact=True).click(timeout=9000)
    expect(admin.get_by_text("Cần đối chiếu mẫu",exact=True)).to_be_visible()
    expect(admin.get_by_label("Tin nhắn",exact=True)).to_have_count(0)
    expect(admin.get_by_text("Đồng bộ nhiều tab",exact=True)).to_be_visible()
    admin.get_by_text("Xem SĐT người mua").click()
    admin.get_by_text("Ẩn 0000000001").click()
    expect(admin.get_by_text("Điều khoản giao dịch",exact=True)).to_be_visible()
    expect(admin.get_by_text("Thông tin phòng",exact=True)).to_be_visible()
    admin.get_by_text("Nhật ký và ghi chú nội bộ",exact=True).click()
    admin.get_by_label("Ghi chú nội bộ").fill("Ghi chú mẫu riêng")
    admin.get_by_text("Lưu ghi chú nội bộ").click()
    expect(admin.get_by_text("Ghi chú mẫu riêng",exact=True)).to_be_visible()
    admin.set_viewport_size({"width":375,"height":780})
    assert admin.evaluate("document.body.scrollWidth<=window.innerWidth")
    admin.get_by_text("Rời phòng",exact=True).click()
    admin.get_by_text("Vào quan sát",exact=True).click(timeout=9000)
    admin.get_by_text("Nhật ký và ghi chú nội bộ",exact=True).click()
    expect(admin.get_by_text("Ghi chú mẫu riêng",exact=True)).to_be_visible()
    box.fill("Mình trao đổi ngay trong phòng")
    box.press("Enter")
    expect(admin.get_by_text("Mình trao đổi ngay trong phòng",exact=True)).to_be_visible(timeout=9000)
    buyer.get_by_text("Rút yêu cầu tranh chấp",exact=True).click()
    expect(seller.get_by_text("Mở tranh chấp",exact=True)).to_be_visible(timeout=9000)
    expect(admin.get_by_text("Phiên quan sát đã kết thúc.")).to_be_visible(timeout=9000)
    expect(buyer.get_by_text("Ghi chú mẫu riêng")).to_have_count(0)
    print("PASS FE5E/F browser: Buyer, Seller, Observer, contact, notes, responsive layout, rejoin, single chat, opener withdrawal")
    browser.close()
    print("PASS FE5 browser 1280/375: presence, paging, plain text, receipts, offline catch-up, lost response and reload")
