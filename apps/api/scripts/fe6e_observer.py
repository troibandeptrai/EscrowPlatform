"""Exercise the invited observer and participants in the disposable main web run."""
from playwright.sync_api import expect


def verify_observer(buyer, seller, admin, message):
    def button(page, name):
        return page.get_by_role("button", name=name, exact=True)

    for member in [buyer, seller]:
        expect(button(member, "Đề nghị hoàn tất")).to_have_count(0)
        expect(member.get_by_role("textbox")).to_have_count(1)
    search = admin.get_by_label("Tìm phòng tranh chấp")
    search.fill("không khớp")
    expect(button(admin, "Vào quan sát")).to_have_count(0)
    button(admin, "Xóa tìm kiếm").click()
    button(admin, "Vào quan sát").click()
    expect(admin.get_by_text(message, exact=True)).to_be_visible()
    expect(admin.get_by_text("Cần đối chiếu bản mô tả", exact=True)).to_be_visible()
    expect(admin.get_by_label("Tin nhắn", exact=True)).to_have_count(0)
    expect(button(admin, "Rút yêu cầu tranh chấp")).to_have_count(0)
    expect(buyer.get_by_text("Quản trị viên đang quan sát", exact=True)).to_be_visible()
    admin.set_viewport_size({"width": 375, "height": 810})
    button(admin, "Xem SĐT người bán").click()
    expect(button(admin, "Ẩn 0000000002")).to_be_visible()
    admin.evaluate("window.dispatchEvent(new Event('blur'))")
    expect(admin.get_by_text("0000000002", exact=False)).to_have_count(0)
    admin.get_by_text("Nhật ký và ghi chú nội bộ", exact=True).click()
    expect(admin.get_by_text("Đã xem SĐT người bán", exact=True)).to_be_visible()
    private = "Ghi chú riêng FE6E"
    admin.get_by_label("Ghi chú nội bộ", exact=True).fill(private)
    button(admin, "Lưu ghi chú nội bộ").click()
    expect(admin.get_by_text(private, exact=True)).to_be_visible()
    assert admin.evaluate("document.documentElement.scrollWidth <= innerWidth")
    box = seller.get_by_label("Tin nhắn", exact=True)
    box.fill("Trao đổi chung FE6E")
    box.press("Enter")
    expect(admin.get_by_text("Trao đổi chung FE6E", exact=True)).to_be_visible()
    for member in [buyer, seller]:
        expect(member.get_by_text(private, exact=True)).to_have_count(0)
    admin.context.set_offline(True)
    try:
        expect(admin.get_by_text(message, exact=True)).to_have_count(0)
        expect(admin.get_by_text(private, exact=True)).to_have_count(0)
    finally:
        admin.context.set_offline(False)
    expect(admin.get_by_text(message, exact=True)).to_be_visible()
    button(admin, "Rời phòng").click()
    expect(admin.get_by_text(message, exact=True)).to_have_count(0)
    button(admin, "Vào quan sát").click()
    expect(admin.get_by_text(message, exact=True)).to_be_visible()
    admin.set_viewport_size({"width": 1100, "height": 850})
    print("PASS FE6E observer search, mobile, read-only, phone audit, notes, shared chat, offline and rejoin", flush=True)
