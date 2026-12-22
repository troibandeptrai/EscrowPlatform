"""End-to-end checks in the isolated FE6 database. No live payment services."""
from playwright.sync_api import expect


def button(page, name):
    return page.get_by_role("button", name=name, exact=True)


def archive(page, root):
    page.goto(root)
    page.get_by_role("tab", name="Lịch sử phòng", exact=True).click()
    return page.get_by_role("group", name="Lọc lịch sử phòng")


def journey(buyer, seller, root):
    target = buyer.url.split("?")[0].removeprefix(root)
    print("FE6C_FIXTURE JOURNEY", flush=True)
    for page in (buyer, seller):
        expect(button(page, "Trao đổi")).to_be_enabled()
        button(page, "Trao đổi").click()
    text = "Kiểm tra lịch sử FE6G"
    box = buyer.get_by_label("Tin nhắn", exact=True)
    box.fill(text)
    box.press("Enter")
    expect(seller.get_by_text(text, exact=True)).to_be_visible()
    button(seller, "Mở tranh chấp").click()
    seller.get_by_label("Lý do tranh chấp").fill("Đối chiếu nội dung mẫu FE6G")
    button(seller, "Xác nhận mở tranh chấp").click()
    expect(buyer.get_by_text("Đối chiếu nội dung mẫu FE6G", exact=True)).to_be_visible()
    expect(button(buyer, "Rút yêu cầu tranh chấp")).to_have_count(0)
    button(seller, "Rút yêu cầu tranh chấp").click()
    button(buyer, "Đề nghị hoàn tất").click()
    button(seller, "Đồng ý hoàn tất").click()
    expect(seller.get_by_text("Chờ xử lý thanh toán",exact=True)).to_be_visible()
    stamps = []
    for page, role in [(buyer, "BUYER"), (seller, "SELLER")]:
        summary = page.get_by_role("region", name="Kết quả phòng")
        expect(summary.get_by_role("heading", name="Giao dịch đã hoàn tất")).to_be_visible()
        stamp = summary.locator("time").get_attribute("datetime")
        assert stamp
        stamps.append(stamp)
        expect(page.get_by_label("Tin nhắn", exact=True)).to_have_count(0)
        expect(button(page, "Mở tranh chấp")).to_have_count(0)
        filters = archive(page, root)
        filters.get_by_label("Kết quả").select_option("COMPLETED")
        card = page.locator('a[href="' + target + '"]')
        expect(card.locator("time")).to_have_attribute("datetime", stamp)
        filters.get_by_label("Vai trò của bạn").select_option("SELLER" if role == "BUYER" else "BUYER")
        expect(card).to_have_count(0)
        filters.get_by_label("Vai trò của bạn").select_option(role)
        search = page.get_by_label("Tìm phòng", exact=True)
        search.fill("không có kết quả")
        expect(card).to_have_count(0)
        search.fill("FE6B")
        expect(card).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        card.click()
        expect(summary.locator("time")).to_have_attribute("datetime", stamp)
        page.reload()
        expect(summary.locator("time")).to_have_attribute("datetime", stamp)
        expect(page.get_by_role("log")).to_contain_text(text)
        summary.get_by_role("button").click()
        events = page.get_by_role("region", name="Lịch sử hoạt động")
        expect(events.get_by_role("listitem").first).to_contain_text("Đã hoàn tất")
        expect(events).not_to_contain_text(text)
        expect(page.get_by_role("textbox")).to_have_count(0)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert stamps[0] == stamps[1]
    print("PASS FE6G fresh room, claim, synthetic confirmation, shared chat, seller withdrawal, completion, archive and reload", flush=True)


def terminal_cases(page, root, paid_path):
    for value, label in [("CANCELLED", "Đã hủy"), ("EXPIRED", "Phòng đã hết hạn")]:
        filters = archive(page, root)
        filters.get_by_label("Kết quả").select_option(value)
        card = page.locator("a.transaction-card")
        if value == "CANCELLED":
            expect(card).to_have_count(2)
            card = card.first
        expect(card).to_have_count(1)
        expect(card).to_contain_text(label)
        stamp = card.locator("time").get_attribute("datetime")
        assert stamp
        card.click()
        result = page.get_by_role("region", name="Kết quả phòng")
        expect(result.locator("time")).to_have_attribute("datetime", stamp)
        expect(result.get_by_role("heading", name=label, exact=True)).to_be_visible()
        expect(result).not_to_contain_text("Hoàn tất lúc")
        expect(page.get_by_role("textbox")).to_have_count(0)
        expect(button(page, "Đề nghị hoàn tất")).to_have_count(0)
    page.goto(root + paid_path)
    expect(page.get_by_role("log")).to_be_visible()
    print("PASS FE6F separate expired and cancelled room histories", flush=True)
