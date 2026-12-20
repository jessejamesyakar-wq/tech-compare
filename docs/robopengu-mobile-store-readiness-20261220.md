# Mobil mağaza hazırlığı — 20 Aralık 2026 (HOLD)

Bu belge bir yayın onayı değildir; hesap/sözleşme/ödeme, erişim değişikliği, imzalı dağıtım veya mağaza gönderimi yapılmadı.

## Resmî gereklilikler
- Android: yeni uygulama/güncelleme targetSdk >= 36 (31 Ağustos 2026); AAB, imzalama, native kod varsa 64 bit ve 16 KB sayfa uyumluluğu. <https://support.google.com/googleplay/android-developer/answer/11926878> ve <https://support.google.com/googleplay/android-developer/answer/17492799>.
- Yeni kişisel Play hesabı (13 Kasım 2023 sonrası): 12 gönüllü test kullanıcısı, kesintisiz 14 gün kapalı test ve ardından production erişim başvurusu. Hesap cihaz/kimlik doğrulaması; kuruluş hesabında D-U-N-S gerekliliği. <https://support.google.com/googleplay/android-developer/answer/14151465>, <https://support.google.com/googleplay/android-developer/answer/13628312>, <https://support.google.com/googleplay/android-developer/answer/6112435>.
- iOS: Xcode >= 26 ve iOS SDK >= 26, iOS hedefi >= 13; Nisan 2027 için iOS 27 SDK ve hedef iOS 15 hazırlığı. <https://developer.apple.com/support/upcoming-requirements/> ve <https://developer.apple.com/app-store/submitting/>.
- Apple 4.2: web sayfası kılıfından öte işlev; 5.1: verinin ne zaman nereye gittiğini açıkla, üçüncü taraf AI ile kişisel veri paylaşımı öncesinde açık izin; hesap oluşturulabiliyorsa uygulamadan silme, 4.8 sosyal giriş eşdeğerliği/istisnaları. <https://developer.apple.com/app-store/review/guidelines/>.
- Google AI içerik kuralı: uygulama içi uygunsuz yanıt bildirme ve gerçek moderasyon süreci. Data safety beyanı, gizlilik politikası, hesap varsa uygulama içinden ve web üzerinden silme talebi. <https://support.google.com/googleplay/android-developer/answer/13985936>, <https://support.google.com/googleplay/android-developer/answer/13327111>.
- Apple şahıs şirketi/single-person business bireysel kayıt, yasal ad satıcı olarak görünür; $99/yıl. Google $25 tek sefer; şirket türünü ve D-U-N-S doğrulamasını hesap açmadan önce kontrol et. <https://developer.apple.com/programs/enroll/>. Ücret ve sözleşme sahip onayı olmadan işlem yok.

## Kabul kapıları (açık, test edilmedi)
- [ ] Uygulama kapsamı ve kalıcı paket kimliği; Android ve iOS native proje, yapı ve imza; imzalı AAB / Xcode archive.
- [ ] Gerçek Android/iPhone: 360–430 pt/dp, klavye/ekran güvenli alanları, TalkBack/VoiceOver, büyük yazı, açık/koyu sistem, ağ kesintisi, arka plan/ön plan, uygulama kapatma/yeniden açma.
- [ ] Gerçek AI sağlayıcı erişilebilirliği, görüşme iptal/yeniden deneme, gecikme, yanlış/uygunsuz yanıt raporu, yetkili test hesabı; görüntü/ses/dosya izinleri reddedildiğinde işlevsel geri dönüş.
- [ ] Veri envanteri: mesaj, oturum, hafıza, dosya/ses/fotoğraf, sağlayıcı, log/analitik, saklama ve silme. Sır veya gerçek kullanıcı verisi testlere girmez.
- [ ] İnceleme erişimi ve açıklamalar, gerçek ekran görüntüleri, yaş/içerik derecelendirmesi ve veri güvenliği/Apple App Privacy formu.
- [ ] Mağaza sahibi hesabı ve onayları; test ve yayın ancak kullanıcı yetkisi sonrası. Başarıyı yalnız exact SHA, gerçek cihaz ve gerçek hizmet kanıtıyla bildir.

## RoboPengu / Aceleetme
Kaynak tabanı ab58df64. Next.js web uygulaması, public/manifest.json ve mobil 3B varlık hazırlama scripti mevcut; incelenen kök dizinde Android/iOS native proje yok. Manifest tek ICO ikonu içeriyor, mağaza paketi değildir. Bu dal yalnız sohbet akışı, kesinti durumu, hata gösterimi ve izole testler; katalog, fiyat, stok, DB, model varlıkları ve provider env/flag değişmez. 

Odaklı test: `node --test scripts/test-robopengu-stream.mjs` (Node 24; 15/15 yerel, SSE route bloğu sentetik sağlayıcıyla). Tam Next build/React cihaz testi, gerçek Gemini, merkezi atomik kota ve geniş katalog doğruluğu kabulü açık. Native paket oluşturulmadı.
