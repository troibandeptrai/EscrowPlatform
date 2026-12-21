"""Admin sessions use only the temporary PostgreSQL test rooms."""
from playwright.sync_api import expect


def verify_directory(page):
    def button(name):
        return page.get_by_role("button", name=name, exact=True)

    page.set_viewport_size({"width": 375, "height": 820})
    page.get_by_role("button", name="Tất cả phòng").click()
    search = page.get_by_label("Tìm phòng quan sát")
    search.fill("LP-TEST3")
    button("Vào quan sát").click()
    expect(page.get_by_text("Thông tin phòng", exact=True)).to_be_visible()
    expect(page.get_by_text("Lý do tranh chấp", exact=True)).to_have_count(0)
    expect(page.get_by_label("Tin nhắn", exact=True)).to_have_count(0)
    expect(button("Mở tranh chấp")).to_have_count(0)
    expect(button("Đề nghị hoàn tất")).to_have_count(0)
    page.get_by_text("Nhật ký và ghi chú nội bộ", exact=True).click()
    expect(page.get_by_text("Tham gia quan sát", exact=True)).to_be_visible()
    button("Rời phòng").click()
    search.fill("")
    finished = page.locator("div").filter(has=button("Vào quan sát")).filter(
        has_text="Đã hoàn tất").locator(":scope > button").filter(has_text="Vào quan sát")
    finished.first.click()
    expect(page.get_by_text("Thông tin phòng", exact=True)).to_be_visible()
    expect(page.get_by_label("Tin nhắn", exact=True)).to_have_count(0)
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    button("Rời phòng").click()
    page.get_by_role("button", name="Tranh chấp ưu tiên").click()
    page.set_viewport_size({"width": 1100, "height": 850})
    print("PASS FE6H mobile directory, independent access before dispute and closed history", flush=True)
