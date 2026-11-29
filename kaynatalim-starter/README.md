# Kaynaşalım — React başlangıç projesi

## İçerik
- Koyu mor/mavi modern arayüz
- Kadın / erkek / herkes eşleşme tercihi
- Başlat ve durdur
- Gerçek yerel kamera ve mikrofon izni (`getUserMedia`)
- Kamera ve mikrofon aç/kapat
- Mobil uyumlu iki video paneli

## Çalıştırma
1. Node.js LTS kur.
2. Bu klasörde terminal aç.
3. `npm install`
4. `npm run dev`
5. Terminalde verilen `http://localhost:...` adresini aç.

## GitHub ve Vercel
- Proje klasörünü GitHub'da yeni bir depoya yükle.
- Vercel'de **Add New → Project** seçip GitHub deposunu bağla.
- Framework: Vite; Build Command: `npm run build`; Output Directory: `dist`.
- Deploy'a bas.

## Önemli: Bu henüz tam eşleşmeli sohbet değildir
Bu başlangıç sürümü gerçek yerel kamerayı açar; karşı taraf paneli gerçek bir WebRTC akışı bağlanana kadar boş kalır. Sahte video veya sahte eşleşme kullanılmaz.
İki kullanıcının gerçekten eşleşmesi için ayrıca güvenli sunucu tarafı matchmaking, sinyalleşme (offer/answer/ICE), Supabase politikaları ve gerekirse TURN servisi kurulmalıdır. Bu arayüz tek başına başka bir ziyaretçiyi bulamaz.
Kamera/mikrofon erişimi yayın ortamında HTTPS gerektirir. Tarayıcı izinleri reddedilirse hata gösterilir.
