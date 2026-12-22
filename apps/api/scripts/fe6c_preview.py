"""Drive a disposable fixture through the parent process, never via an HTTP write."""
from playwright.sync_api import expect


def verify(buyer, seller, root, locked, paid_path):
    pages = (buyer, seller)
    for page in pages:
        page.goto(root + "/room/" + locked)
        expect(page.get_by_role("button", name="Trao đổi", exact=True)).to_be_disabled()
    expect(buyer.get_by_role("img", name="Khung QR minh họa")).to_be_visible()
    expect(seller.locator('[aria-label="Khung QR minh họa"]')).to_have_count(0)
    for step, title in [
        ("DETECTED", "Đang xác minh thanh toán"),
        ("FAILED", "Thanh toán không thành công"),
        ("EXPIRED", "Yêu cầu thanh toán đã hết hạn"),
        ("CONFIRMED", "Đã xác nhận thanh toán mẫu"),
    ]:
        if step == "FAILED":
            seller.context.set_offline(True)
        print("FE6C_FIXTURE", step, flush=True)
        for page in pages:
            if step == "FAILED" and page == seller:
                seller.context.set_offline(False)
            chat = page.get_by_role("button", name="Trao đổi", exact=True)
            if step == "CONFIRMED":
                expect(chat).to_be_enabled()
                expect(page.get_by_text("Mở tranh chấp", exact=True)).to_be_visible()
                page.get_by_role("button", name="Thanh toán", exact=True).click()
            else:
                expect(chat).to_be_disabled()
                expect(page.get_by_text("Mở tranh chấp", exact=True)).to_have_count(0)
            expect(page.get_by_role("heading", name=title, exact=True)).to_be_visible()
            expect(page.locator('[aria-label="Khung QR minh họa"]')).to_have_count(0)
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        if step == "EXPIRED":
            buyer.reload()
            expect(buyer.get_by_role("heading", name=title, exact=True)).to_be_visible()
    def click(page, label):
        page.get_by_role("button", name=label, exact=True).click()
    click(buyer,"Yêu cầu hủy giao dịch")
    click(seller,"Từ chối")
    click(seller,"Yêu cầu hủy giao dịch")
    click(seller,"Rút đề nghị")
    click(buyer,"Yêu cầu hủy giao dịch")
    click(seller,"Đồng ý hủy giao dịch")
    expect(buyer.get_by_text("Chờ xử lý hoàn tiền",exact=True)).to_be_visible()
    for page in pages:
        expect(page.get_by_role("heading", name="Đã hủy", exact=True)).to_be_visible()
        page.goto(root + paid_path)
        expect(page.get_by_role("log")).to_be_visible()
    print("PASS FE6C waiting, verification, failed, expiry, reload, reconnect and confirmed access", flush=True)
