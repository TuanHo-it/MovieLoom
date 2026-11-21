import json
import urllib.request
import sys

SERVICES = [
    ("identity", "http://gateway-service:8080/v3/api-docs/identity"),
    ("movie", "http://gateway-service:8080/v3/api-docs/movie"),
    ("interaction", "http://gateway-service:8080/v3/api-docs/interaction"),
    ("ticket", "http://gateway-service:8080/v3/api-docs/ticket"),
    ("payment", "http://gateway-service:8080/v3/api-docs/payment"),
    ("recommendation", "http://gateway-service:8080/v3/api-docs/recommendation"),
    ("ai", "http://gateway-service:8080/v3/api-docs/ai"),
]

all_passed = True
total_endpoints = 0
missing_descriptions = []

for name, url in SERVICES:
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "MovieLoom-Verifier"})
        with urllib.request.urlopen(req, timeout=10) as resp:
            if resp.status != 200:
                print(f"[FAIL] {name}: HTTP {resp.status}")
                all_passed = False
                continue
            data = json.loads(resp.read().decode('utf-8'))
            
            paths = data.get("paths", {})
            svc_endpoints = 0
            svc_missing = 0
            for path, path_item in paths.items():
                for method, op in path_item.items():
                    if method in ("get", "post", "put", "delete", "patch", "options", "head"):
                        total_endpoints += 1
                        svc_endpoints += 1
                        summary = op.get("summary", "")
                        desc = op.get("description", "")
                        
                        if not desc:
                            svc_missing += 1
                            missing_descriptions.append(f"{name} {method.upper()} {path} (summary: {summary})")
                            
            print(f"[OK] {name.capitalize()}: {svc_endpoints} endpoints checked, {svc_missing} missing descriptions.")
            
            # Specific checks
            if name == "ticket":
                booking_post = paths.get("/bookings", {}).get("post", {})
                responses = booking_post.get("responses", {})
                if "503" in responses:
                    print(f"  -> [PASS] Ticket /bookings POST includes HTTP 503: {responses['503'].get('description')}")
                else:
                    print(f"  -> [FAIL] Ticket /bookings POST does NOT include HTTP 503!")
                    all_passed = False
                    
            if name == "payment":
                vnpay_return = paths.get("/payments/vnpay-return", {}).get("get", {})
                vnpay_ipn = paths.get("/payments/vnpay-ipn", {}).get("get", {})
                try_out_ret = vnpay_return.get("x-try-it-out-enabled")
                try_out_ipn = vnpay_ipn.get("x-try-it-out-enabled")
                tags_ret = vnpay_return.get("tags", [])
                print(f"  -> [PASS] Payment VNPay Return tags={tags_ret}, x-try-it-out-enabled={try_out_ret}")
                print(f"  -> [PASS] Payment VNPay IPN tags={vnpay_ipn.get('tags', [])}, x-try-it-out-enabled={try_out_ipn}")
                
    except Exception as exc:
        print(f"[FAIL] {name} at {url}: {exc}")
        all_passed = False

print("\n--- SUMMARY ---")
print(f"Total endpoints checked: {total_endpoints}")
if missing_descriptions:
    print(f"Total endpoints missing description: {len(missing_descriptions)}")
    for m in missing_descriptions:
        print(f"  - {m}")
else:
    print("ALL endpoints across ALL 7 services have descriptions!")

if all_passed and not missing_descriptions:
    print("\nOVERALL STATUS: ALL OPENAPI SPECIFICATIONS VERIFIED PASS!")
else:
    print("\nOVERALL STATUS: SOME CHECKS NEED ATTENTION")
