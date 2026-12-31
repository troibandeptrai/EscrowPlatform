"""Run against a local API-mode web build. All API responses are synthetic."""
import os
import sys
from playwright.sync_api import sync_playwright, expect

port = int(sys.argv[1]) if len(sys.argv) > 1 else 3088
url = f"http://127.0.0.1:{port}"
stamp = "2026-12-22T03:00:00Z"
room = dict(roomId="room_00000000-0000-4000-8000-000000000001",
            roomCode="LP-Test1", status="TERMS_PENDING", amount=10000,
            role="SELLER", createdAt=stamp, setupExpiresAt=stamp,
            terms=dict(title="Đèn đọc sách", description="Mẫu", additionalTerms=""))

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
    for width in [1280, 375, 320]:
        page = browser.new_page(viewport={"width": width, "height": 850})
        page.set_default_timeout(7000)
        page.route("**/api/v1/identity", lambda route: route.fulfill(
            json=dict(principalId="sample", accessLevel="USER")))
        fixtures = [dict(room, roomId=f"room_00000000-0000-4000-8000-{i:012d}",
                         terms=dict(room["terms"], title=f"Đèn đọc sách {i}")) for i in range(1,14)]
        responses = [(503, {}), (200, []), (200, fixtures), (503, {})]

        def respond(route):
            status, payload = responses.pop(0)
            route.fulfill(status=status, json=payload)

        page.route("**/api/v1/rooms", respond)
        page.goto(url)
        expect(page.get_by_text("Không thể tải danh sách phòng")).to_be_visible()
        expect(page.locator(".home-hero")).to_contain_text("Thỏa thuận rõ ràng.")
        expect(page.get_by_role("link", name="Tạo giao dịch", exact=True)).to_have_attribute("href", "/create")
        expect(page.get_by_label("Mã phòng giao dịch", exact=True)).to_be_visible()
        expect(page.locator(".metric-card")).to_have_count(0)
        expect(page.locator('a[href="/admin"]')).to_have_count(0)
        page.get_by_role("button", name="Thử lại").click()
        expect(page.get_by_text("Bạn chưa có phòng giao dịch")).to_be_visible()
        page.get_by_role("button", name="Làm mới").click()
        card = page.locator('.transaction-card[data-role="SELLER"]')
        expect(card).to_have_count(12)
        page.get_by_role("button", name="Trang sau").click()
        expect(card).to_have_count(1)
        search = page.get_by_label("Tìm phòng", exact=True)
        search.fill("sach den 12")
        expect(card).to_have_count(1)
        expect(card).to_contain_text("Đèn đọc sách 12")
        search.fill("xyz")
        expect(card).to_have_count(0)
        page.get_by_text("Xóa bộ lọc").click()
        expect(card).to_have_count(12)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.get_by_role("button", name="Quản lý danh tính").click()
        page.keyboard.press("Escape")
        expect(page.locator(".profile-menu")).to_have_count(0)
        page.get_by_role("button", name="Làm mới").click()
        expect(page.get_by_text("Không thể tải danh sách phòng")).to_be_visible()
        expect(card).to_have_count(0)
        page.get_by_label("Mã phòng giao dịch", exact=True).fill(" LP-Ab12C ")
        page.get_by_role("button", name="Tiếp tục tham gia").click()
        expect(page.locator('[name="join-code"]')).to_have_value("LP-Ab12C")
        for path in ["/help", "/terms", "/privacy", "/recovery", "/settings/notifications", "/join", "/create"]:
            page.goto(url + path)
            expect(page.locator("main")).to_be_visible()
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), (width, path)
        page.close()
        print("PASS FE8", width)
    for width in [1280, 375]:
        page = browser.new_page(viewport={"width": width, "height": 850})
        page.set_default_timeout(8000)
        role = "USER"
        calls = []
        status = 200
        data = [dict(id="id1", roomId=room["roomId"], title="Phòng từ API", code=None,
                     createdAt=stamp, invitedAt=None, status="TERMS_PENDING")]
        def directory(route):
            calls.append(role)
            route.fulfill(status=status, json=data)
        page.route("**/api/v1/identity", lambda r: r.fulfill(
            json=dict(principalId="test", accessLevel=role)))
        verified = False
        def security(route):
            if not verified: return route.fulfill(json=dict(verified=False,configured=True))
            route.fulfill(json=dict(verified=True,role="SECURITY",sessions=[dict(id="test",current=True,started=stamp,expires=stamp)],events=[]))
        def verify(route):
            global verified
            verified = True
            route.fulfill(json=dict(verified=True))
        page.route("**/api/v1/admin/security", security)
        page.route("**/api/v1/admin/security/verify", verify)
        page.route("**/api/v1/observer/disputes/all", directory)
        page.route("**/api/v1/health", lambda r: r.fulfill(json={"status":"ok"}))
        for asset in ("dashboard.js", "finance.js", "finance-view.js", "dashboard.css"):
            assert page.request.get(url + "/admin-demo/" + asset).status == 404
        page.goto(url + "/admin-demo/index.html")
        expect(page).to_have_url(url + "/admin")
        expect(page.get_by_text("Phiên hiện tại không có quyền quan sát.")).to_be_visible()
        assert not calls
        role = "ADMIN"
        page.reload()
        page.get_by_label("Mật khẩu quản trị").fill("fixture-only")
        assert not calls
        page.get_by_label("Mã từ ứng dụng xác thực").fill("123456")
        page.get_by_role("button", name="Xác thực",exact=True).click()
        expect(page.get_by_text("Phòng từ API")).to_be_visible()
        page.get_by_role("button", name="Lọc theo Chờ thống nhất điều kiện").click()
        expect(page.get_by_role("button", name="Vào quan sát")).to_have_count(1)
        status = 503
        page.get_by_role("button", name="Tải lại danh sách").click()
        expect(page.get_by_text("Không tải được danh sách.", exact=False)).to_be_visible()
        expect(page.get_by_text("Phòng từ API")).to_have_count(0)
        page.get_by_role("button", name="Phòng chờ thanh toán", exact=True).click()
        expect(page.get_by_text("Chưa kết nối danh sách phòng chờ thanh toán.")).to_be_visible()
        expect(page.locator("[data-demo-card]")).to_have_count(0)
        expect(page.get_by_text("DEMO-", exact=False)).to_have_count(0)
        expect(page.get_by_text("Đánh dấu đã xử lý mẫu", exact=False)).to_have_count(0)
        page.get_by_role("button", name="Dòng tiền", exact=True).click()
        expect(page.get_by_text("Chưa có nguồn báo cáo dòng tiền cho phiên này.")).to_be_visible()
        page.get_by_role("button", name="Tình trạng hệ thống").click()
        expect(page.get_by_text("API phản hồi", exact=True)).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.get_by_role("button", name="Security / SOC").click()
        expect(page.get_by_text("Phiên hiện tại",exact=True)).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert set(calls) == {"ADMIN"}
        page.close()
        print("PASS FE8.3 admin", width)
    browser.close()
