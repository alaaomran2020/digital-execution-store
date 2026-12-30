#!/usr/bin/env python3
"""Apply the DE product-upgrade release to data/products.json.

Run from the repo root:  python3 update_catalog.py
Then:                    node qa/storefront-build.mjs --write
Then:                    node qa/store-qa.mjs   (drift + copy gates)

Only the fields the user approved are touched: display name, version, short
description, the offer copy, lifecycle.published_version and last_updated.
Slugs, prices, status, previews and identity stay exactly as they are.
"""
import json
import sys

DATE = "2026-12-30"

RELEASE = {
    "teacher-professional-toolkit": {
        "name": "مساعد الحصص",
        "version": "4.0.0",
        "short": "نظام عربي لإدارة الطلاب والمجموعات والحصص والحضور والواجبات والتقييمات والتحصيل والمتابعة، في ملف واحد يعمل بدون إنترنت.",
        "outcome": "تدير شغلك التعليمي اليومي من مكان واحد، وتعرف مين دفع ومين متأخر قبل ما تسأل.",
        "contents": ["لوحة التحكم", "الطلاب", "المجموعات والحصص", "الحضور", "الواجبات والتقييمات", "الرسوم والتحصيل", "المتابعة", "التقارير"],
    },
    "lawyer-professional-toolkit": {
        "name": "مساعد المكتب القانوني",
        "version": "2.0.0",
        "short": "نظام عربي لمكتب المحاماة: قضايا وجلسات ومستندات وأتعاب وتحصيل، في ملف واحد بدون إنترنت.",
        "outcome": "كل قضية بجلساتها ومستنداتها وأتعابها في مكان واحد.",
        "contents": ["لوحة التحكم", "العملاء", "القضايا", "الجلسات", "المستندات", "الأتعاب والمصروفات", "الفواتير والتحصيل", "التقارير"],
    },
    "clinic-medical-center-os": {
        "name": "مساعد العيادة",
        "version": "7.0.0",
        "short": "نظام عربي للعيادات والمراكز: مرضى ومواعيد وزيارات وخدمات وفواتير وتحصيل ومتابعة، في ملف واحد يعمل بدون إنترنت.",
        "outcome": "مواعيد المرضى وزياراتهم وحساباتهم مظبوطة، من غير دفاتر ولا ملفات متفرقة.",
        "contents": ["لوحة التحكم", "المرضى", "المواعيد", "الزيارات", "الخدمات والأسعار", "الفواتير والتحصيل", "المتابعة", "التقارير"],
    },
    "freelancer-business-os": {
        "name": "مساعد الفريلانسر",
        "version": "6.0.0",
        "short": "نظام عربي للفريلانسر: عملاء وعروض ومشاريع ومهام وتسليمات وفواتير وتحصيل وحاسبة تسعير، في ملف واحد يعمل بدون إنترنت.",
        "outcome": "تعرف سعرك وشغلك ومستحقاتك، وتسلّم في ميعادك.",
        "contents": ["لوحة التحكم", "العملاء", "العروض", "المشاريع والمهام", "التسليمات", "الفواتير والتحصيل", "حاسبة التسعير", "التقارير"],
    },
    "social-seller-ecommerce-os": {
        "name": "مساعد البيع أونلاين",
        "version": "5.0.0",
        "short": "نظام عربي للبيع أونلاين: منتجات ومخزون وطلبات وشحن ومرتجعات وتحصيل وربح لكل طلب، في ملف واحد يعمل بدون إنترنت.",
        "outcome": "تعرف ربح كل طلب ومخزونك المتبقي من غير ما تفتح خمس ملفات.",
        "contents": ["لوحة التحكم", "المنتجات والمخزون", "الطلبات", "الشحن", "المرتجعات", "الفواتير والتحصيل", "أرباح الطلبات", "التقارير"],
    },
    "graphic-designer-business-os": {
        "name": "مساعد الاستوديو",
        "version": "8.0.0",
        "short": "نظام عربي للاستوديو والمصمم: عملاء وطلبات، عروض، مشاريع بمراحلها، تسليمات واعتمادات، جولات تعديل وإضافات مدفوعة، وفواتير وتحصيل، في ملف واحد يعمل بدون إنترنت.",
        "outcome": "جولات التعديل والإضافات المدفوعة بتتحسب، فشغلك الزيادة مبيضيعش.",
        "contents": ["لوحة التحكم", "العملاء", "طلبات التصميم", "العروض", "المشاريع والمراحل", "التسليمات والاعتمادات", "جولات التعديل والإضافات", "الفواتير والتحصيل", "حاسبة التسعير", "التقارير"],
    },
    "professional-services-office-os": {
        "name": "مساعد مكاتب الخدمات",
        "version": "9.0.0",
        "short": "نظام عربي لمكاتب الخدمات: طلبات وملفات بمستنداتها ومواعيدها وأتعابها وفواتيرها، في ملف واحد بدون إنترنت.",
        "outcome": "كل ملف بمستنداته ومواعيده وأتعابه، وتعرف اللي ناقص.",
        "contents": ["لوحة التحكم", "العملاء", "طلبات الخدمة", "العروض", "ملفات الخدمة", "المستندات", "المواعيد والمتابعة", "الأتعاب والتعديلات", "الفواتير والتحصيل", "التقارير"],
    },
    "agricultural-engineer-toolkit": {
        "name": "مساعد المزرعة",
        "version": "3.0.0",
        "short": "نظام عربي للمزارع: حقول ومواسم وعمليات وري وتسميد، عمالة ومخزون، وتكلفة وربح الموسم، في ملف واحد بدون إنترنت.",
        "outcome": "تعرف تكلفة كل موسم وربحه وإنتاجية الفدان.",
        "contents": ["لوحة التحكم", "المزارع والحقول", "المواسم", "العمليات", "الري والتسميد", "المكافحة والمتابعة", "العمالة", "المخزون", "الحصاد", "إغلاق الموسم", "التقارير"],
    },
    "business-os-unified": {
        "name": "مساعد الأعمال",
        "version": "2.0.0",
        "short": "نظام عربي لإدارة نشاط تجاري أو خدمي: عملاء وفرص، فواتير وتحصيل، مشاريع، مخزون وطلبات، وملفات خدمة، في ملف واحد بدون إنترنت.",
        "outcome": "نفس الملف يشتغل فريلانسر أو متجر أو مكتب خدمات.",
        "contents": ["لوحة التحكم", "العملاء والفرص", "العروض والفواتير والتحصيل", "المشاريع والمهام", "المنتجات والمخزون والطلبات", "ملفات الخدمة والمواعيد", "حاسبة التسعير", "التقارير"],
    },
}


def main():
    path = "data/products.json"
    doc = json.load(open(path, encoding="utf-8"))
    products = doc["products"] if isinstance(doc, dict) else doc
    touched = 0
    for product in products:
        rel = RELEASE.get(product.get("slug"))
        if not rel:
            continue
        product["name"] = rel["name"]
        product["version"] = rel["version"]
        product["short_description"] = rel["short"]
        product["last_updated"] = DATE
        offer = product.setdefault("offer", {})
        offer["outcome"] = rel["outcome"]
        offer["contents"] = rel["contents"]
        lifecycle = product.setdefault("lifecycle", {})
        lifecycle["published_version"] = rel["version"]
        touched += 1
    if touched != len(RELEASE):
        print(f"expected {len(RELEASE)} products, touched {touched}", file=sys.stderr)
        return 1
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(doc, fh, ensure_ascii=False, indent=1)
        fh.write("\n")
    print(f"updated {touched} products in {path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
