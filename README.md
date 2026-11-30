# BlumeCore

## Yapay zekâ ile geliştirme

Bu projede yeni bir sohbetin başlangıç noktası [AGENTS.md](AGENTS.md) dosyasıdır. Ajan önce [proje haritasını](docs/PROJECT_MAP.md) ve [son geliştirme kayıtlarını](docs/DEVELOPMENT_LOG.md) okur; isteği ilgili ekran, API, servis ve testlerle eşleştirip kaynak kodu inceler. Değişiklikten sonra ilgili harita bölümlerini ve geliştirme kaydını aynı çalışma içinde günceller.

Codex, proje talimatlarını `AGENTS.md` üzerinden başlangıçta yükler ([resmî açıklama](https://learn.chatgpt.com/docs/agent-configuration/agents-md)). Bu dosyayı otomatik okumayan başka bir araçta ilk mesaja “Önce AGENTS.md dosyasını oku ve uygula” ekleyin. Güncelleme, bu talimatları izleyen ajanın geliştirme işinin bir parçasıdır; dosyaları arka planda izleyen ayrı bir servis yoktur.

Başka bir clone, branch veya worktree üzerinden çalışırken bu rehber dosyalarının o çalışma kopyasında da bulunduğundan emin olun.

## Vercel ve Firebase dağıtımı

### 1. Production ve Preview ortamları

Vercel’de Production için şu değerleri tanımlayın:

- Firebase tarayıcı ayarları için `NEXT_PUBLIC_FIREBASE_*` ve aynı Firebase projesine ait `FIREBASE_ADMIN_PROJECT_ID`, `FIREBASE_ADMIN_CLIENT_EMAIL`, `FIREBASE_ADMIN_PRIVATE_KEY`.
- `ADMIN_FIREBASE_UID` ve `CRON_SECRET`. Sahip UID’si Firebase kurallarıyla eşleşmeli. `ADMIN_FIREBASE_UID` ve anahtarları sunucu tarafında tutun.
- GitHub işlemleri için `GITHUB_TOKEN` ve `GITHUB_ALLOWED_OWNER`. Müşteri videosu entegrasyonu kullanılıyorsa `CUSTOMER_VIDEO_SYNC_SECRET`.

`MOCK_AUTH` tanımlıysa Vercel derlemesi durur. Production alan adı ve Vercel’in kendi dağıtım adresleri oturum işlemlerinde tanınır. Ek bir alan adı kullanıyorsanız `SESSION_ALLOWED_ORIGINS` değişkenine virgülle ayrılmış tam HTTPS origin’leri yazın.

Preview için Vercel Authentication ve Standard Protection’ı etkin tutun. Canlı projenin `NEXT_PUBLIC_FIREBASE_*` değerlerini Production kapsamına alın. Tam işlevli Preview kurulacaksa ayrı bir Firebase projesi, ayrı sahip UID’si ve yalnızca test depoları için yetkilendirilmiş GitHub kimliği tanımlayın. Preview’da kullanılacak Firebase kurallarını test hesabının UID’sine göre düzenleyin ve yalnızca o projeye uygulayın.

### 2. Firestore kurallarını yayımlama

Vercel sürümünü dağıtın ve giriş akışını kontrol edin. Ardından kuralları doğru Firebase projesine yayımlayın:

```bash
npx firebase-tools deploy --only firestore:rules --project <firebase-project-id>
```

Katalog ve takvim için tarayıcının koleksiyon bazlı izinleri vardır. Oyuncu, mod erişimi, kuyruk ve denetim kaydı yazmalarını Firebase Admin yürütür. Ayarlar’daki tüm cihazlardan çıkış, Firebase tokenlarını iptal eder ve tarayıcı Firestore erişimi için `auth_revocations` altında bir zaman eşiği kaydeder. Firebase yönetim panelinden ayrı bir iptal işlemi yapıldığında doğrudan Firestore erişimini de sonlandırmak için aynı eşiği Admin SDK ile güncelleyin.

Yayımdan sonra geçerli sahip hesabıyla giriş, katalog/takvim işlemleri ve yönetim API’lerini kontrol edin. Script CSP’si `Report-Only` modundadır. Next.js’in satır içi başlangıç betiklerini de raporladığından, daha sıkı script politikasını uygulamadan önce Preview’da izinli betikler için nonce veya hash doğrulaması yapın.

### 3. Vercel Cron Job Verification
- Verify that `vercel.json` includes the automated synchronization job:
  ```json
  {
    "crons": [
      {
        "path": "/api/cron/github-sync",
        "schedule": "0 3 * * *"
      }
    ]
  }
  ```
- In Vercel Project Settings > Cron Jobs, confirm that `/api/cron/github-sync` is active.

### 4. Git Security Verification
- Ensure that `.env*` and `*serviceAccount*.json` files are **never committed** to Git (verified in `.gitignore`).

---

## Getting Started

First, run the development server:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

### Testing
- `npm test`: Runs all unit and propagation test suites.
- `npm run test:emulator`: Runs security rules and concurrent transaction outbox tests against real Cloud Firestore Emulator.
