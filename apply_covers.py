#!/usr/bin/env python3
"""Wire the ten new 1:1 covers into the store build.

Run from the repo root AFTER the covers are copied to covers/:
    python3 apply_covers.py
    node qa/storefront-build.mjs --write
    node qa/store-qa.mjs

For each product it writes
  assets/social/product-<slug>-20261230.png   the cover as delivered (1600x1600)
  assets/opt/<slug>-card.webp                 720x720, quality 82   (catalog card)
  assets/opt/<slug>-hero.webp                 1200x1200, quality 84 (product hero)
and points product.image at the new PNG. Previews (the gallery of real app
screenshots) are left alone.
"""
import json
import os
import sys

from PIL import Image

DATE = "20261230"
COVERS = {
    "teacher-professional-toolkit": "covers/de-cover-01-teacher.png",
    "lawyer-professional-toolkit": "covers/de-cover-02-lawyer.png",
    "clinic-medical-center-os": "covers/de-cover-03-clinic.png",
    "freelancer-business-os": "covers/de-cover-04-freelancer.png",
    "social-seller-ecommerce-os": "covers/de-cover-05-online-sales.png",
    "graphic-designer-business-os": "covers/de-cover-06-studio.png",
    "professional-services-office-os": "covers/de-cover-07-services-office.png",
    "agricultural-engineer-toolkit": "covers/de-cover-08-farm.png",
    "business-os-unified": "covers/de-cover-09-business.png",
    "restock-desk": "covers/de-cover-10-restock.png",
}


def main():
    path = "data/products.json"
    doc = json.load(open(path, encoding="utf-8"))
    products = doc["products"] if isinstance(doc, dict) else doc
    done = 0
    for product in products:
        src = COVERS.get(product.get("slug"))
        if not src:
            continue
        if not os.path.exists(src):
            print(f"missing cover: {src}", file=sys.stderr)
            return 1
        slug = product["slug"]
        big = f"assets/social/product-{slug}-{DATE}.png"
        os.makedirs("assets/social", exist_ok=True)
        os.makedirs("assets/opt", exist_ok=True)
        image = Image.open(src).convert("RGB")
        if image.size != (1600, 1600):
            print(f"{src} is {image.size}, expected 1600x1600", file=sys.stderr)
            return 1
        image.save(big, "PNG", optimize=True)
        image.resize((720, 720), Image.LANCZOS).save(f"assets/opt/{slug}-card.webp", "WEBP", quality=82, method=6)
        image.resize((1200, 1200), Image.LANCZOS).save(f"assets/opt/{slug}-hero.webp", "WEBP", quality=84, method=6)
        product["image"] = big
        done += 1
    if done != len(COVERS):
        print(f"expected {len(COVERS)} products, wrote {done}", file=sys.stderr)
        return 1
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(doc, fh, ensure_ascii=False, indent=1)
        fh.write("\n")
    print(f"wired {done} covers")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
