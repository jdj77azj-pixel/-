# دليل استخراج وتحديث تطبيق Android APK — مهمتي (Mahamti)

## الوضع الحالي في بيئة التطوير السحابية
- يحتوي المشروع على مجلد Android الكامل والجاهز للبناء في المسار: `android/` (تم توليده ومزامنته عبر Capacitor).
- نظراً لأن بيئة التشغيل الحالية تحتوي على Node.js فقط ولا تتضمن حزمة **Java JDK / Android SDK**، لم يتم تصدير ملف `.apk` الثنائي داخل هذه البيئة مباشرة، ولكن المشروع مهيأ وجاهز تماماً لاستخراج الـ APK بخطوة واحدة على جهازك أو عبر GitHub Actions.

## الطريقة الأولى (الأسرع): البناء التلقائي عبر GitHub Actions
1. ارفع المشروع إلى مستودع GitHub.
2. افتح تبويب **Actions** ثم شغّل Workflow باسم **Build Mahamti Android APK**.
3. أدخل رابط الخادم السحابي المنشور في حقل `api_base_url` (مثال: `https://ais-pre-rrqms5wf7ko2bsnnueqqje-86882845537.europe-west2.run.app`).
4. بعد انتهاء التشغيل (دقيقتان تقريباً)، قم بتنزيل ملف **`mahamti-android-apk`** وثبّته مباشرة على هاتف Android.

## الطريقة الثانية: البناء محلياً عبر Android Studio أو الطرفية
1. ثبّت **Node.js 20+** و **Java 17 (JDK)** و **Android Studio / Android SDK**.
2. نفّذ الأوامر التالية من مجلد المشروع:
   ```bash
   npm install
   VITE_API_BASE_URL="https://YOUR_BACKEND_URL" npm run build
   npx cap sync android
   cd android
   ./gradlew assembleDebug
   ```
3. ستجد ملف APK الجاهز للتثبيت المباشر في:
   `android/app/build/outputs/apk/debug/app-debug.apk`
4. لإصدار نسخة Production موقّعة:
   افتح مجلد `android/` في **Android Studio** -> **Build** -> **Generate Signed Bundle / APK** -> اختر **APK**.

## التحديثات المستقبلية بدون فقدان البيانات
- جميع الحسابات والشركات والمشاريع والمهام محفوظة في قاعدة البيانات السحابية على الخادم (`data/mahamti.db`).
- يحمل التطبيق معرّف الحزمة الثابت `com.mahamti.app`.
- عند إصدار تحديث جديد مستقبلاً، قم فقط بزيادة `versionCode` (مثلاً من `1` إلى `2`) و `versionName` في `android/app/build/gradle`، ثم ابنِ الـ APK الجديد وثبّته فوق النسخة السابقة؛ ولن تُحذف أي بيانات أو حسابات.

## التجهيز المستقبلي لنسخة iPhone (iOS)
- حزمة `@capacitor/ios` مثبتة ومهيأة في `capacitor.config.ts`.
- عند الرغبة في إصدار نسخة iOS على جهاز Mac مع Xcode، نفّذ فقط:
  ```bash
  npx cap add ios
  npx cap sync ios
  npx cap open ios
  ```
