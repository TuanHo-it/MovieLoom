import sys
import os
import subprocess

# Tu dong phat hien va chuyen sang moi truong ao .venv cua ai-service neu chay bang Python toan cuc
VENV_PYTHON = os.path.abspath(os.path.join(os.path.dirname(__file__), "ai-service", ".venv", "Scripts", "python.exe"))
try:
    import fastapi
except ModuleNotFoundError:
    if os.path.exists(VENV_PYTHON) and sys.executable.lower() != VENV_PYTHON.lower():
        result = subprocess.run([VENV_PYTHON] + sys.argv)
        sys.exit(result.returncode)
    else:
        raise

# Them duong dan ai-service vao sys.path
sys.path.append(os.path.abspath("ai-service"))
if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8')
import hybrid_service

def test_hybrid_system():
    print("=" * 86)
    print(" KIỂM THỬ THỰC NGHIỆM HỆ THỐNG GỢI Ý LAI (WEIGHTED HYBRID RECOMMENDATION)")
    print("   Công nghệ: FAISS Vector 384-d (Content-Based) + Adjusted Cosine (Collaborative Filtering)")
    print("   Tính năng: Chuẩn hóa thang đo Min-Max, Trọng số động αu, Booking Boosting")
    print("=" * 86)

    # 1. Kiem thu User co nhieu luot danh gia (User 3: 26 ratings)
    print("\n[TEST CASE 1] Người dùng giàu dữ liệu (User ID: 3 | 26 ratings)")
    res_user3 = hybrid_service.generate_hybrid_recommendations(user_id=3, top_k=5)
    print(f"-> Phân loại: {res_user3.user_status_label}")
    print(f"-> Trọng số áp dụng: Content-Based = {res_user3.applied_alpha*100:.0f}%, Collaborative Filtering = {res_user3.cf_weight*100:.0f}%")
    print(f"-> Số vé đã đặt: {res_user3.user_bookings_count}")
    print("\nTop 5 Phim Đề Xuất:")
    for idx, item in enumerate(res_user3.recommendations):
        boost_tag = " [🎟️ BOOKING BOOSTED +20%]" if item.booking_boosted else ""
        print(f"  #{idx+1}. {item.title:<30} | Match: {item.match_percentage:>2}% | S_CB: {item.cb_score:.3f} | S_CF: {item.cf_norm_score:.3f} | S_Final: {item.final_score:.3f}{boost_tag}")
        print(f"      Lý do: {item.explanation}")

    # 2. Kiem thu User Cold-Start (User moi tinh, 0 ratings, 0 bookings)
    print("\n" + "-" * 86)
    print("[TEST CASE 2] Người dùng mới tinh (Cold Start - User ID: 99999 | 0 ratings)")
    res_cold = hybrid_service.generate_hybrid_recommendations(user_id=99999, top_k=5)
    print(f"-> Phân loại: {res_cold.user_status_label}")
    print(f"-> Trọng số áp dụng: Content-Based = {res_cold.applied_alpha*100:.0f}%, Collaborative Filtering = {res_cold.cf_weight*100:.0f}%")
    print("\nTop 5 Phim Đề Xuất:")
    for idx, item in enumerate(res_cold.recommendations):
        print(f"  #{idx+1}. {item.title:<30} | Match: {item.match_percentage:>2}% | S_CB: {item.cb_score:.3f} | S_Final: {item.final_score:.3f}")
        print(f"      Lý do: {item.explanation}")

    # 3. Kiem thu voi trong so tuy chinh (Custom Alpha)
    print("\n" + "-" * 86)
    print("[TEST CASE 3] Tùy chỉnh trọng số thủ công (Ép α = 0.80 cho User ID 3)")
    res_custom = hybrid_service.generate_hybrid_recommendations(user_id=3, top_k=3, custom_alpha=0.80)
    print(f"-> Trọng số áp dụng: Content-Based = {res_custom.applied_alpha*100:.0f}%, Collaborative Filtering = {res_custom.cf_weight*100:.0f}%")
    for idx, item in enumerate(res_custom.recommendations):
        print(f"  #{idx+1}. {item.title:<30} | Match: {item.match_percentage:>2}% | S_CB: {item.cb_score:.3f} | S_Final: {item.final_score:.3f}")

if __name__ == "__main__":
    test_hybrid_system()
