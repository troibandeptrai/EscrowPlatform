import json, os, sys, time
from playwright.sync_api import sync_playwright, expect

data = json.load(sys.stdin)
root = data["root"]
room = "/room/" + data["room"]
expect.set_options(timeout=45000)

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"), headless=not data["demo"])

    if data.get("manual"):
        from playwright.sync_api import Error
        contexts = []
        for index, role in enumerate(("Buyer", "Seller", "Admin")):
            ctx = browser.new_context(no_viewport=True)
            contexts.append(ctx)
            ctx.add_cookies([dict(name="escrow_session", value=data["cookies"][index], url=root, httpOnly=True)])
            page = ctx.new_page()
            route = "/admin" if index == 2 else room
            print(role, root + route, flush=True)
            try:
                page.goto(root + route, wait_until="commit", timeout=110000)
            except Error:
                print(role, "Navigation failed. Reload the tab.", flush=True)
        print("MANUAL: no automated clicks. Close all windows to stop. Limit 50 min.", flush=True)
        deadline = time.monotonic() + 3000
        while browser.is_connected() and time.monotonic() < deadline:
            pages = [pg for ctx in contexts for pg in ctx.pages if not pg.is_closed()]
            if not pages:
                break
            try:
                pages[0].wait_for_timeout(500)
            except Error:
                if browser.is_connected() and not pages[0].is_closed():
                    time.sleep(0.2)
        if browser.is_connected():
            browser.close()
        sys.exit(0)

    errors = []

    def session(index, width):
        ctx = browser.new_context(viewport={"width": width, "height": 850})
        ctx.add_cookies([dict(name="escrow_session", value=data["cookies"][index], url=root, httpOnly=True)])
        page = ctx.new_page()
        page.on("console", lambda msg: errors.append(msg.text[:120])
                if "two children with the same key" in msg.text else None)
        page.on("pageerror", lambda error: errors.append(str(error)[:120]))
        page.goto(root, timeout=110000)
        expect(page.get_by_text("Không gian giao dịch của bạn", exact=True)).to_be_visible()
        return page

    def participant(index, width):
        page = session(index, width)
        expect(page.locator('a[href="/admin"]')).to_have_count(0)
        page.locator('a[href="/room/' + data["locked"] + '"]').click()
        expect(page.get_by_role("button", name="Trao đổi", exact=True)).to_be_disabled()
        expect(page.get_by_role("textbox")).to_have_count(0)
        expect(page.get_by_text("Mở tranh chấp", exact=True)).to_have_count(0)
        page.get_by_role("button", name="Hoạt động", exact=True).click()
        expect(page.get_by_role("region", name="Lịch sử hoạt động")).to_contain_text("Chờ thanh toán")
        page.goto(root)
        page.locator('a[href="' + room + '"]').click()
        expect(page.get_by_role("log")).to_be_visible()
        return page

    from fe6b_entry import entry
    from fe6fg_history import journey, terminal_cases
    pair = entry(browser, root, data["api"], errors, creator_role="BUYER")
    journey(*pair, root)
    for tested in pair:
        tested.context.close()
    creator, guest = entry(browser, root, data["api"], errors)
    buyer = participant(0, 1280)
    seller = participant(1, 375)
    for page, role, accent in [(buyer,"BUYER","#1e5942"),(seller,"SELLER","#a33146")]:
        surface = page.locator('[data-room-role="'+role+'"]')
        expect(surface).to_be_visible()
        assert surface.evaluate("el=>getComputedStyle(el).getPropertyValue('--green').trim()")==accent
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    print("PASS FE7 buyer green and seller red", flush=True)
    from fe6c_preview import verify
    verify(buyer, seller, root, data["locked"], room)
    terminal_cases(seller, root, room)
    from fe6d_chat import check_chat
    check_chat(buyer, seller)
    admin = session(2, 1100)
    admin.locator('a[href="/admin"]').click()
    expect(admin.get_by_text("Phòng mới tạo", exact=True)).to_be_visible()
    assert buyer.context.request.get(data["api"]+"/api/v1/preview/results").status==403
    admin.get_by_role("button", name="Phòng chờ thanh toán", exact=True).click()
    expect(admin.locator("[data-demo-card]").first).to_be_visible()
    for card in admin.locator("[data-demo-card] summary").all(): card.click()
    expect(admin.get_by_text("Demo B · 0000000002 · DU LIEU MAU B",exact=True)).to_be_visible()
    expect(admin.get_by_text("Demo · 0000000000 · DU LIEU MAU",exact=True)).to_be_visible()
    admin.locator("[data-demo-card]").filter(has_text="Hoàn tiền").get_by_role("button",name="Đánh dấu đã xử lý mẫu").click()
    expect(admin.get_by_text("✓ Đã xử lý", exact=True)).to_be_visible()
    print("PASS FE7K buyer cancellation, seller completion, sample profiles and admin gate",flush=True)
    admin.get_by_role("button", name="Tổng quan").click()
    import re
    admin.get_by_role("button", name=re.compile(r"^Đã hoàn tất\s*\d+$")).click()
    expect(admin.get_by_label("Trạng thái phòng")).to_have_value("COMPLETED")
    expect(admin.get_by_role("button", name="Vào quan sát").first).to_be_visible()
    admin.get_by_role("button", name="Tổng quan").click()
    from fe6h_global import verify_directory
    verify_directory(admin)
    other = buyer.context.new_page()
    other.goto(root + "/admin/disputes")
    expect(other.get_by_text("Phiên hiện tại không có quyền quan sát.")).to_be_visible()
    other.close()
    denied = buyer.context.request.get(data["api"] + "/api/v1/observer/disputes")
    if denied.status != 403:
        raise AssertionError("Participant should not access observer API")
    seller.get_by_role("button", name="Điều khoản", exact=True).click()
    expect(seller.get_by_text("Đối chiếu hai phiên bản", exact=True).first).to_be_visible()
    seller.get_by_role("button", name="Trao đổi", exact=True).click()
    message = "Đối chiếu tài liệu trên web chính"
    box = buyer.get_by_role("textbox")
    box.fill(message)
    box.press("Enter")
    expect(seller.get_by_text(message, exact=True)).to_be_visible()
    seller.get_by_role("button", name="Hoạt động", exact=True).click()
    history = seller.get_by_role("region", name="Lịch sử hoạt động")
    expect(history).to_contain_text("Chờ hai bên thống nhất")
    expect(history).not_to_contain_text(message)
    seller.get_by_role("button", name="Trao đổi", exact=True).click()
    buyer.get_by_text("Mở tranh chấp", exact=True).click()
    panel = buyer.get_by_role("complementary", name="Tranh chấp")
    expect(panel.get_by_text("Điều khoản giao dịch", exact=True)).to_be_visible()
    expect(panel.get_by_text("LP-TEST3", exact=True)).to_be_visible()
    expect(buyer.get_by_text("Xác nhận mở tranh chấp", exact=True)).to_be_disabled()
    buyer.get_by_label("Lý do tranh chấp").fill("Cần đối chiếu bản mô tả")
    buyer.get_by_text("Xác nhận mở tranh chấp").click()
    expect(seller.get_by_text("Đã báo quản trị viên", exact=True)).to_be_visible()
    expect(seller.get_by_text("Rút yêu cầu tranh chấp", exact=True)).to_have_count(0)
    admin.get_by_role("button", name="Tranh chấp ưu tiên").click()
    expect(admin.get_by_role("heading", name="Tranh chấp", exact=True)).to_be_visible()
    from fe6e_observer import verify_observer
    verify_observer(buyer, seller, admin, message)
    buyer.get_by_text("Rút yêu cầu tranh chấp", exact=True).click()
    expect(admin.get_by_text("Phiên quan sát đã kết thúc.")).to_be_visible()
    expect(seller.get_by_text("Mở tranh chấp", exact=True)).to_be_visible()
    buyer.get_by_role("button", name="Đề nghị hoàn tất", exact=True).click()
    seller.get_by_role("button", name="Từ chối", exact=True).click()
    expect(buyer.get_by_role("button", name="Đề nghị hoàn tất", exact=True)).to_be_visible()
    if errors:
        raise AssertionError(errors)
    print("PASS FE6A Next.js home, participant rooms, chat, admin guard, observation and withdrawal", flush=True)
    if data["demo"]:
        guest.context.close()
        creator.context.close()
        print("Web chính · 3 phiên mẫu · Đóng cả ba cửa sổ để dừng · Tối đa 30 phút", flush=True)
        deadline = time.monotonic() + 1800
        while browser.is_connected() and time.monotonic() < deadline:
            active = [page for page in (buyer, seller, admin) if not page.is_closed()]
            if not active:
                break
            try:
                active[0].wait_for_timeout(500)
            except Exception:
                if not active[0].is_closed() and browser.is_connected():
                    raise
    browser.close()
