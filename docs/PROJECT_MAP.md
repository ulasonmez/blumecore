# BlumeCore — Proje haritası

İlk kaynak kod incelemesi: **2026-10-03**. Bu belge mevcut kodun yol haritasıdır; canlı ortamın doğrulandığı anlamına gelmez. Sonraki değişikliklerin kapsamı ve doğrulaması [geliştirme kaydında](DEVELOPMENT_LOG.md) tutulur. Çalışma kuralları: [AGENTS.md](../AGENTS.md).

## 1. Projenin amacı ve teknik yapı

BlumeCore, tek sahibinin YouTuber ilişkilerini, takip süreçlerini, video atamalarını, gelir/giderlerini, ekibini ve Minecraft mod erişimlerini yönettiği özel bir yönetim uygulamasıdır. Minecraft oyuncu UUID'leri, izin verilen modların GitHub depolarındaki README allowlist içeriğine senkronize edilir.

- Next.js App Router **16.4.6**, React **19.2.9**, TypeScript strict; sürümler için asıl kaynak `package.json` ve `package-lock.json`.
- Firebase Authentication + Firestore; tarayıcı için `src/lib/firebase.ts`, sunucu için `src/lib/firebase-admin.ts`.
- CSS Modules ve `src/app/globals.css`; Lucide ikonları, date-fns tarih işlemleri, dnd-kit sürükleme/sıralama.
- Ayrı backend uygulaması yok; sunucu uçları `src/app/api` altındaki Next.js route handler'larıdır.
- GitHub REST istemcisi `src/lib/github/client.ts`; kalıcı senkronizasyon kuyruğu Firestore'dadır. `vercel.json`, `/api/cron/github-sync` için `0 3 * * *` zamanlamasını içerir.
- `next.config.ts` React Compiler'ı açar. `tsconfig.json` içindeki `@/*` alias'ı `src/*` ile eşleşir.

## 2. Kullanıcı bir bölümden söz ettiğinde nereden başlanır?

Tablodaki yollar depo köküne göredir. Sayfa klasörlerindeki `*.module.css` dosyaları aynı ekranın stilleridir. İlgili satırdan başla, ardından import ve çağrıları takip et.

| Kullanıcının sözünü ettiği alan | İlk okunacak dosyalar | Bağlantılı kod / veri |
| --- | --- | --- |
| Giriş, oturum, yetkisiz erişim, giriş döngüsü | `src/app/login/page.tsx`, `src/app/api/auth/session/route.ts` | `src/lib/server-auth.ts`, `src/lib/api-client.ts`, `src/lib/auth-context.tsx`, `src/app/(protected)/layout.tsx` |
| Ana sayfa, Follow Ups, takip, notlar, aşamalar | `src/app/(protected)/home/page.tsx`, `src/components/StatusesModal.tsx` | `src/lib/statuses.ts`, `src/lib/follow-up-statuses.ts` (Old Customer / Payment Pending tanıma); `followups`, `statuses`, `youtubers`, `groups` |
| Bekleyen ödeme, tahsilat (Follow Ups) | `src/components/UnpaidVideosModal.tsx`, `src/components/UnpaidVideosModal.module.css`, `src/lib/unpaid-videos.ts`, `src/lib/use-unpaid-video-groups.ts` | Otomatik pencere; yalnızca Follow Ups başlığındaki “Beklenen Ödemeler” düğmesi açar; `assignments`, `records`, `youtube_videos`, `team` (aracılar) salt okunur; tutarlar `assignments.price`; gruplar kapalı açılır; `tests/unpaid-videos.test.ts` |
| YouTuber listesi, katalog, ülke/grup, kanal | `src/app/(protected)/catalog/page.tsx`, `src/components/GroupModal.tsx` | `youtubers`, `groups`; ülke başlıkları ve filtreleri Türkçe alfabetik; silme: `src/app/api/youtubers/[youtuberId]/route.ts` |
| Onay bekleyen müşteri videosu önerileri (Telegram “onay bekleyen öneri”) | `src/components/CustomerVideoSuggestionsModal.tsx`, `src/components/CustomerVideoSuggestionReview.tsx`, `src/lib/customer-video-review.ts` | YouTubers başlığındaki “Onay Bekleyen Videolar” düğmesi ve atama kartlarındaki `CustomerVideoLink`; `assignments.customerVideoSuggestion` istemci transaction'ıyla onaylanır/reddedilir; karar `src/lib/customer-video-sync.ts`; `tests/customer-video-sync.test.ts` |
| YouTuber adı düzenleme | `src/components/YoutuberNameEditor.tsx`, `src/components/CalendarModal.tsx` | `youtubers.name`; katalog, Follow Ups araması ve video detayındaki atamalar güncel adı kullanır |
| YouTuber kanal linki ve 2. kanal düzenleme | `src/components/ChannelLinkEditor.tsx`, `src/components/ChannelLinkEditor.module.css`, `src/lib/channel-url.ts` | `youtubers.channelUrl`, `youtubers.secondChannelUrl`; `CalendarModal` içinde açılıp kapanan iki bölüm; `getYoutuberChannelUrls`; `tests/channel-url.test.ts` |
| YouTuber detayındaki takvim ve oyuncular | `src/components/CalendarModal.tsx`, `src/components/MinecraftPlayersTab.tsx` | `assignments`, `records`, `youtube_videos`; oyuncu API'leri; Para sekmesinden ödeme düzenleme `RecordModal` ile; Videolar sekmesindeki düzenle düğmesi not ve fiyatı (`assignments.price`) satır içinde birlikte düzenler |
| Ödemeye video bağlama, video ödeme durumu (ödendi/kısmi/ödenmedi) | `src/lib/payment-links.ts`, `src/components/PaymentVideoLinks.tsx` | `records.paidVideos` (eski `paidAssignments` okunur); seçim `RecordModal`, rozetler `CalendarModal` ve `BrokerModal`; `tests/payment-links.test.ts` |
| Takvim, video atama, gelir/gider, kayıt düzenleme | `src/app/(protected)/calendar/page.tsx`, `src/components/RecordModal.tsx` | Ay gezinmesi Firebase hesap oluşturma ayından güncel aya kadardır; `records`, `assignments`, `team`, `youtube_videos`; gelir/gider toplamlarının görünürlüğü `src/lib/income-visibility.ts`; atama silme API'si |
| Ekip, aracı, broker, komisyon | `src/app/(protected)/team/page.tsx`, `src/components/BrokerModal.tsx` | `team` içindeki `member` / `broker` rolleri; `records`, `assignments` |
| Video listesi, video kartı, sıralama, link + proje ID ile ekleme | `src/app/(protected)/videos/page.tsx`, `src/components/VideoGridItem.tsx` | `youtube_videos`, `assignments`; video silme API'si; proje ID'li ekleme `src/app/api/videos/quick-add/route.ts`; kartta “N YouTuber Atandı” rozeti ve altında her zaman “Mod: ad” rozeti (dikey sütun) |
| Video detayı, videoya mod bağlama (video başına tek mod), YouTuber erişimi | `src/components/VideoDetailModal.tsx`, `src/components/YoutuberModAccessModal.tsx` | `src/app/api/videos/[videoId]/mods/route.ts`, `src/lib/mods/video-mod-link.ts`, `src/app/api/mods/[modId]/access/route.ts`; fiyat, ödeme durumu ve kazanılan tutar `src/lib/video-earnings.ts` |
| Modlar sekmesi, mod ekleme/düzenleme | `src/app/(protected)/videos/page.tsx`, `src/components/ModModal.tsx` | `src/app/api/mods/route.ts`, `src/app/api/mods/[modId]/route.ts`, `src/lib/mods/types.ts` |
| GitHub bağlantı testi, depo oluşturma | `src/components/ModModal.tsx` | `src/app/api/mods/test-connection/route.ts`, `src/app/api/mods/provision-repository/route.ts`, `src/lib/mods/mod-provisioning.ts`, `src/lib/github/client.ts` |
| Mod detayı, README kontrolü, legacy UUID, senkronizasyon | `src/components/ModDetailModal.tsx` | `src/app/api/mods/[modId]` altındaki uçlar; `src/lib/mods/mod-service.ts`, `src/lib/github/readme-parser.ts` |
| Minecraft oyuncusu, UUID, birincil oyuncu, aktif/pasif | `src/components/MinecraftPlayersTab.tsx`, `src/lib/minecraft-players.ts` | `src/app/api/youtubers/[youtuberId]/minecraft-players` altındaki uçlar; `syncActiveModsForYoutuberChange` |
| Global Blume, tüm modlara UUID ekleme | `src/lib/global-players.ts`, `src/app/api/mods/global-backfill/route.ts` | `REQUIRED_GLOBAL_PLAYERS`, `getGlobalMinecraftPlayersAdmin`, `buildDesiredUuidState` |
| Erişim verme/kaldırma, atama sonrası mod izni | `src/app/api/mods/[modId]/access/route.ts`, `src/app/api/videos/[videoId]/assign-access/route.ts` | `handleVideoAssignmentModAccess`, `recalculateCascadeAccess`, `grantSources`, `manualDecision` |
| Mod arşivleme, geri getirme, kalıcı silme, eski kayıt temizleme | `src/lib/mods/mod-service.ts` | `archiveModProject`, `restoreModProject`, `deleteModProject`, `previewArchivedModsCleanup`, `executeArchivedModsCleanup` |
| Bekleyen/başarısız senkronizasyon, retry, cron | `src/lib/mods/mod-service.ts`, `src/app/api/jobs` | `createOrCoalesceSyncJob`, `processSyncJob`, `processPendingJobs`; `src/app/api/cron/github-sync/route.ts` |
| Ayarlar, çıkış | `src/app/(protected)/settings/page.tsx` | Takvim gelir/gider toplamlarının kalıcı görünürlük ayarı (`user_settings`), Firebase sign-out + `DELETE /api/auth/session` |
| Video atama fiyatı | `src/lib/assignment-price.ts` | `assignments.price`; fiyat girişi `RecordModal` video türünde; gösterim `CalendarModal` Videolar sekmesi, takvim sayfasındaki seçili gün atama kartları ve aylık atama tutarı; `tests/assignment-price.test.ts` |
| Arama kutuları ve aranabilir seçimler | `src/lib/search.ts` | Katalog, Follow Ups, videolar ve modlar ile ödeme, atama, mod bağlama ve erişim seçimleri |
| Alt menü, ortak görünüm, tema, sekme ikonu | `src/components/BottomNav.tsx`, `src/components/ClientLayout.tsx`, `src/app/layout.tsx`, `src/app/globals.css`, `src/app/icon.png` | `src/components/BottomNav.module.css`; sayfa/bileşen CSS Modules dosyaları, modallardaki satır içi stiller ve aşama renkleri için `src/lib/statuses.ts` |

Aracı detayının Para sekmesi, `brokerId` ile ilişkili her `records` ödemesinde `youtuberId` üzerinden güncel YouTuber adını gösterir; kişi bulunamazsa bilinmeyen olarak belirtir. Videolar sekmesi, `brokerId` ile ilişkili her `assignments` belgesini ayrı satır ve sayıda gösterir; aynı video birden fazla satışta tekrar görünür. YouTuber adı canlı `youtubers` kaydından, kayıt bulunamazsa atamadaki kaydedilmiş addan alınır. Video kataloğu kaydı eksikse atama gizlenmez, bilinmeyen video olarak gösterilir. Modal açıkken sahibin tüm `records` ve `assignments` belgelerini dinler ve aracıya ait olanları istemcide `brokerId` ile süzer; böylece ödeme durumu, ödemede aracı seçilmemiş olsa da doğru hesaplanır. Videolar sekmesinde katalogda olan ve mod kaynaklı olmayan her atamada YouTuber detayıyla aynı “Ödendi / Kısmi ödendi / Ödenmedi” rozeti ve üstte durum sayıları vardır (`buildPaymentMapsByYoutuber` + `getYoutuberVideoPaymentStatus`: durum atamanın YouTuber'ının tüm gelir kayıtlarından hesaplanır). Para sekmesindeki gelir kayıtlarında bağlı video adları tam/kısmi bilgisiyle gösterilir. Bu görünüm veri yazmaz; düzenleme düğmesi yoktur.

`src/app/page.tsx`, `/home` adresine yönlendirir. Korumalı URL'ler `/home`, `/videos`, `/calendar`, `/catalog`, `/team`, `/settings` şeklindedir; `(protected)` yalnızca dosya sistemindeki route grubudur.

### Arama kutuları

`createSearchMatcher` (`src/lib/search.ts`) baştaki ve sondaki sorgu boşluklarını yok sayar ve büyük/küçük harften bağımsız kısmi eşleşme yapar. `I`, `İ`, `i` ve `ı` eşdeğer kabul edilir. Diğer harflerin aksanları korunur. Örneğin `isilent`, katalogdaki veya takipteki `İSilent` adını bulur. Tam adla takip başlatma ve YouTuber seçiminde Enter da aynı karşılaştırmayı kullanır. Tam eşleşme varsa kayıtlı YouTuber seçilir.

### YouTuber adı düzenleme

YouTubers kataloğunda kişinin detay başlığındaki “Adı düzenle” düğmesi (`src/components/YoutuberNameEditor.tsx`) mevcut adı düzenlemeye açar. Kaydetme baştaki ve sondaki boşlukları atar, boş adı kabul etmez ve yalnızca harf biçimini değiştiren düzenlemeleri de kaydeder. Bileşen mevcut belgenin `youtubers.name` alanını istemci Firestore SDK’sıyla günceller. Katalog ve detay başlığı canlı dinleyiciden güncellenir. Follow Ups kartı ve araması ile video detayındaki atamalar güncel adı `youtuberId` üzerinden okur, katalog kaydı bulunamazsa ilgili takip veya atama belgesindeki adı gösterir. Ödeme ve erişim bağlantıları mevcut belge kimliğini kullanmaya devam eder.

### YouTuber kanal linki düzenleme

Katalogda bir kişiye tıklanınca açılan `CalendarModal` içinde, Discord ID alanının üstünde açılıp kapanan “Kanal linki” bölümü (`src/components/ChannelLinkEditor.tsx`) bulunur. Başlıkta kayıtlı link (yoksa “Henüz eklenmedi”) görünür; açılınca metin alanı ve Kaydet düğmesi gelir. Bileşen aynı `youtubers` belgesini canlı dinler ve `updateDoc` ile doğrudan istemci Firestore SDK’sıyla yazar (yeni API/migration yok; mevcut sahip kuralları geçerli). `src/lib/channel-url.ts` değeri kırpar, protokol yoksa `https://` ekler, yalnızca http(s) kabul eder; geçersiz değer kaydedilmez. Boş kaydetmek `channelUrl` alanını `deleteField()` ile kaldırır (YouTuber eklerken boş link `null` yazılır; iki durum da “link yok” sayılır). Katalog sayfası modalın başlığındaki “Kanalı Ziyaret Et” bağlantısını canlı `youtubers` listesinden besler, böylece düzenleme hemen yansır.

Aynı bileşen `field="secondChannelUrl"` ile ikinci kez, “2. kanal linki” başlığıyla gösterilir; kaydetme/kaldırma ve doğrulama kuralları aynıdır, yalnızca opsiyonel `youtubers.secondChannelUrl` alanına yazar (eski kayıtlarda alan yoktur, migration gerekmez). İki kanal da doluysa başlıkta “1. Kanalı Ziyaret Et” ve “2. Kanalı Ziyaret Et” bağlantıları görünür. `getYoutuberChannelUrls` (`src/lib/channel-url.ts`) dolu linkleri ana kanal önce olacak şekilde, kırpılmış ve tekilleştirilmiş (büyük/küçük harf ve sondaki `/` yok sayılır) liste olarak döner. Apps Script müşteri videosu akışı bu listeyi iş listesindeki `youtuber.channelUrls` alanından alır ve video aramasını iki kanalda da yapar.

### YouTuber Discord bilgisi ve export

`src/app/(protected)/catalog/page.tsx` yeni YouTuber oluştururken opsiyonel Discord ID alanını doğrudan istemci Firestore SDK’sıyla kaydeder. Kişiye tıklanınca açılan `src/components/CalendarModal.tsx` içindeki `src/components/DiscordContactEditor.tsx`, aynı YouTuber belgesini canlı dinler; ID ekleme/değiştirme ve boş kaydederek alanı kaldırma işlemini `updateDoc` ile yapar. Kaydedilen ID sabit metin ve “Düzenle” düğmesiyle, boş alan “Ekle” düğmesiyle gösterilir. Metin alanı yalnızca ekleme/düzenleme modunda açılır; başarılı kayıttan sonra kapanır, “Vazgeç” taslağı bırakır. Yükleme veya kaydetme sırasında ilgili işlemler devre dışıdır; hata/kayıt sonucu gösterilir. Yeni bir API veya migration gerekmez; mevcut sahip Firestore kuralları geçerlidir.

Follow Ups, Discord ID’yi bağlı YouTuber kaydından okuyup ülke rozetinin hemen yanında gösterir. Katalog ve Follow Ups başlıklarındaki `src/components/DiscordExport.tsx`, mevcut arama/filtre kapsamındaki Discord ID’si dolu kişileri `YouTuber ismi -> discord_id` biçiminde salt okunur metin penceresinde sunar.

Follow Ups export’u, takip aşamaları yerine **ülkelere göre** açılıp kapanan seçim satırları sunar; başlık “Ülkeleri seç”tir. `src/lib/discord-contacts.ts` içindeki `buildFollowUpDiscordCategories`, mevcut arama/statü filtresindeki takiplere bağlı katalog kişilerini alır; Eski müşterileri dışlar: “Old Customer” / “Eski Müşteri” aşamasındaki takip sayılmaz (`isOldCustomerStatus`, `src/lib/follow-up-statuses.ts`; büyük/küçük harf ve boşluk farkı önemsiz) ve kişinin filtreden bağımsız tüm takipleri (`allFollowUps`, ana sayfa `followUps` verir) içinde en son güncelleneni (`lastUpdated`, yoksa `createdAt`) eski müşteri aşamasındaysa kişi hiç listelenmez. En son takibi aktif bir aşamada olan (eski müşteriyken yeniden takip açılan) kişi listelenir. Ülke, kartlarda olduğu gibi kişinin güncel `groupId` kaydının adından; grup bulunamazsa takipteki `country` alanından gelir. Aynı kişinin birden fazla takibi varsa bir kez gösterilir; grup bulunmadığında uygun takipler arasındaki en son güncellenen takip kaydı esas alınır. Boş veya `-` ülke “Ülke belirtilmedi” grubuna alınır ve en sonda gösterilir. Ülkeler ve altlarındaki kişiler Türkçe alfabetik sıralanır; içinde Discord ID'si dolu hiç kimse olmayan ülkeler gösterilmez. Bir ülkenin kutusunu kaldırmak o ülkedeki bütün kişileri export’tan çıkarır. Kategori kutusu o kategoride Discord bilgisi bulunan bütün kişileri seçer/kaldırır; kısmi seçim ara durumla gösterilir. Genişletilen ülkelerin altında YouTuber adı, Discord bilgisi ve tekil seçim kutuları vardır; Discord ID’si olmayan kişiler gösterilir fakat seçilemez. Başlangıçta ID’si dolu ve kalıcı gönderme listesinde olmayan kişiler seçilir (`defaultDiscordSelection`); ülkeler kapalıdır. **Kalıcı gönderme listesi:** genişletilen ülkede Discord ID'si olan her kişinin yanında “Gönderme” düğmesi vardır; basınca `youtubers.discordExportExcluded: true` yazılır (istemci `updateDoc`), kişi seçimden çıkar ve adının yanında kırmızı “Gönderilmeyecek” etiketi görünür. “Listeden çıkar” alanı `deleteField()` ile siler. Listedekiler export her açıldığında işaretsiz gelir; “Tümünü seç” ve ülke kutusu onları işaretlemez, ama tek tek kutularından elle seçilebilirler. Ülke satırında “N gönderilmeyecek” sayısı yazar. Katalog export'unda (seçim arayüzü yok) listedeki kişiler metne alınmaz ve ipucunda sayıları belirtilir. “Tümünü seç” ve “Seçimi temizle” düğmeleri vardır. Boş seçimde metin boş kalır ve Kopyala devre dışıdır. Katalog export’u kategori seçimi içermez.

`buildSelectedDiscordExport` kişi seçimini uygular; `buildDiscordExport`, kişileri belge kimliğiyle tekilleştirir, kopyalanabilir metni ada göre sıralar ve satır sonlarını temizler. Mobil export penceresinde içerik kaydırılır; başlık ve kopyalama alanı kaydırılan içerikten ayrıdır. Checkbox stilleri genel input padding’ini sıfırlar. Kopyala düğmesi Clipboard API kullanır; erişim başarısızsa metni seçip elle kopyalama açıklaması gösterir. Bu akış Discord’a mesaj göndermez; yeni API, Firestore yazma veya migration gerektirmez. Ortak görünüm `src/components/DiscordContacts.module.css` içindedir; dar ekranda düğmeler ve rozetler satır kırar, düzenleme düğmesi tam genişlik alır.

### Takvim ay gezinmesi ve gün göstergeleri

Takvim güncel ayda açılır. İlk girişin geçmiş tarihi uygulamada tutulmadığı için alt sınır Firebase Auth `user.metadata.creationTime` alanındaki hesap oluşturma ayıdır. Tarih eksik, geçersiz veya ilerideyse yalnızca güncel ay açılır. Takvim iki sınır ayını da gösterir ve sınırdaki ilgili ok devre dışıdır. Tarih yerel gece yarısında ve pencere odağı geri geldiğinde yenilenir. Güncel ay görünümü yeni aya otomatik geçer, geçmişteki ay seçimi korunur.

`src/app/(protected)/calendar/page.tsx` gün numarası altında gelir için yeşil, gider için kırmızı, video ataması için mavi nokta gösterir. `Calendar.module.css` bu noktaları 8 piksel çapında, 4 piksel aralıklı ve takvime özel canlı renklerle biçimlendirir. Aynı gün bir türden birden fazla kayıt olsa da o tür için tek nokta oluşur. Üç tür aynı günde yan yana gösterilebilir. Gelir ve gider `records.date` ile, video ataması `assignments.createdAt` ile güne bağlanır. Video noktası takvimin mevcut video atama kapsamını kullanır.

### Video detayı mobil yerleşimi

`src/components/VideoDetailModal.tsx` modalı `createPortal` ile doğrudan `document.body` altında gösterir; açıkken arka sayfanın body kaydırmasını kapatır, kapanırken önceki overflow değerini geri yükler. `src/components/VideoDetailModal.module.css` modalı ekran genişliği ve dinamik ekran yüksekliğiyle sınırlar; başlık sabit kalır, içerik dikey kaydırılır. Bağlı mod adları/anahtarları, GitHub depo bağlantıları, YouTuber adları ve erişim rozetleri dar alanda satır kırar. Mobilde mod bağlama alanı tam genişlik alır; açılır menü bu alana sığar. Mod arama alanı Safari odak yakınlaştırmasını önlemek için 16px yazı kullanır. Veri yolları değişmez: bağlı modlar sunucu API’sinden, atamalar ve erişim/oyuncu bilgileri mevcut Firestore dinleyicilerinden gelir.

**Fiyat ve kazanılan tutar:** Modal açıkken sahibin `records` belgelerini dinler; `summarizeVideoEarnings` (`src/lib/video-earnings.ts`) her atamanın fiyatını (`assignments.price`) ve YouTuber + video ödeme durumunu (`buildPaymentMapsByYoutuber`, Videolar sekmesiyle aynı kural) hesaplar. Atanan YouTuber kartında notun üstünde yeşil fiyat (yoksa sarı “Fiyat yok”) ve Ödendi/Kısmi/Ödenmedi rozeti, ücretsiz atamada “Ücretsiz” rozeti ve varsa aracı gösterilir. Başlığın sağ üstünde, kapatma düğmesinin yanında “$kazanılan / $toplam” rozeti vardır (küsuratsız, en yakın tama yuvarlanır; ör. `$65 / $153`): soldaki durumu **Ödendi** olan atamaların fiyat toplamı (`earned`), sağdaki ücretsiz olmayan ve fiyatı girilmiş tüm atamaların fiyat toplamıdır (`total`, alınacak toplam para). Ödeme kaydı tutarı birden fazla videoyu kapsayabildiği için videoya bölünmez; kısmi ödenen atamalar ve fiyatı girilmemiş ödenmiş atamalar toplama girmez (rozetin `title` ipucunda sayıları yazar). Atama yoksa rozet gösterilmez.

### Ödemeye video bağlama ve ödeme durumu

Gelir kaydı (`records`, `type: 'income'`) opsiyonel `paidVideos: { videoId, coverage: 'full' | 'partial' }[]` alanıyla katalogdaki (`youtube_videos`) bir veya birden fazla videoya bağlanır. Bağlantı videoya yapılır; durum, ödemenin YouTuber'ı + video ikilisiyle hesaplanır ve o YouTuber'ın o videoya ait atamalarında gösterilir (aynı video aynı kişiye iki kez satıldıysa iki atama aynı durumu gösterir). `RecordModal` Gelir türünde YouTuber seçilince `PaymentVideoPicker` (`src/components/PaymentVideoLinks.tsx`) **tüm katalog videolarını** listeler: o YouTuber'a atananlar “Atandı · tarih” etiketiyle en üstte (son atama tarihine göre), diğerleri katalog sırasıyla sonra gelir. Üstteki arama kutusu başlıkta büyük/küçük harf duyarsız arar (`createSearchMatcher`). Seçilen videolar arama dışında kalsa da özet satırında görünür. Her seçili video için “Tam / Kısmi” seçilir; diğer ödemelerden gelen durum rozetle gösterilir. YouTuber değişince seçim sıfırlanır; kayıtta yalnızca katalogda var olan videolar yazılır. Gider kaydına çevrilen düzenlemede `paidVideos` ve `paidAssignments` `deleteField()` ile kaldırılır.

Follow Ups (ana sayfa) başlığındaki “Beklenen Ödemeler” düğmesi `UnpaidVideosModal`'ı açar (yalnızca açıkken mount edilir). YouTubers (katalog) sayfasındaki eski düğme 2026-12-14'te kaldırıldı. Liste otomatiktir, veri yazmaz ve elle kayıt eklenmez: modal açıkken `useUnpaidVideoGroups` (`src/lib/use-unpaid-video-groups.ts`) sahibin tüm `assignments`, `records`, `youtube_videos` ve aracı (`team`, `role: 'broker'`) belgelerini dinler; `buildUnpaidVideoGroups` (`src/lib/unpaid-videos.ts`) her YouTuber için aynı `buildVideoPaymentMap` kuralıyla yalnızca **Ödenmedi** durumundaki atamaları alır. Kısmi ödenenler, ücretsiz (`isFree`) atamalar, `source: 'mods'` atamaları ve katalogda olmayan videolar listelenmez; gider kayıtları sayılmaz. YouTuber başına grup, Türkçe alfabetik; gruplar **varsayılan kapalı**, açılan gruplar modal kapanınca sıfırlanır. Görünüm eski manuel listeyle aynıdır (2026-12-14): pencere başlığında “Toplam: $X.XX”, grup başlığında gri “N ödeme” rozeti, “Toplam: $X.XX” ve varsa aracılar; satırda video adı (eski açıklama yerinde), varsa atama notu, altında yeşil tutar (`assignments.price`; yoksa sarı “Fiyat yok”) ve varsa “Aracı: ad · ödeme aracıdan alınacak” satırı. Atama tarihi ve “N video ödenmedi” yazısı gösterilmez. Satırlar en yeni atama önce sıralanır; aynı video iki kez satıldıysa iki satır olur.

**Tutarlar:** Grup tutarı (`UnpaidVideoGroup.totalAmount`) o kişinin ödenmemiş videolarının fiyat toplamıdır; fiyatsız videolar toplama girmez; toplam `unpricedCount` sıfırdan büyükse pencere başlığında sarı “· N fiyatsız” yazar. Başlık özeti `summarizeUnpaidVideoGroups`, tutar biçimi `formatUsd` (`$40.00`, `$42.50`) ile üretilir. Video ödeme kaydına tam bağlanınca tutarıyla birlikte listeden düşer. Kısmi ödenen videonun kalan tutarı izlenmez (liste dışıdır).

**Eski manuel liste kaldırıldı (2026-12-14):** Follow Ups'taki manuel `PendingPaymentsModal` ve `src/lib/pending-payments.ts` silindi; sahip manuel kayıtları otomatik listeyle eşleştirdikten sonra otomatik liste esas alındı. `pendingPayments` koleksiyonundaki eski belgeler silinmedi; uygulama artık bu koleksiyonu okumaz veya yazmaz (Firestore kurallarında izin duruyor).

**Takibin otomatik “Ödeme bekleniyor” aşamasına alınması:** `RecordModal` video ataması (mod gönderimi) veya gelir kaydı kaydettikten sonra `syncFollowUpPaymentPending` (`src/lib/sync-follow-up-payment-status.ts`) çağırır. Fonksiyon kişinin `assignments`, `records` ve tüm `youtube_videos` belgelerini okuyup `buildUnpaidVideoGroups` ile ödenmemiş video olup olmadığına bakar. Varsa ve sahibin `statuses` listesinde “Payment Pending” / “Ödeme Bekleniyor” adlı aşama bulunuyorsa (`findPaymentPendingStatusName`), kişinin takiplerinden hiçbiri zaten bu aşamada değilse en son güncellenen takibi (`pickFollowUpForPaymentPending`) bu aşamaya alır; elle aşama değişimiyle aynı biçimde sistem notu (“… otomatik güncellendi (bekleyen ödeme var).”), `lastNote` ve `lastUpdated` yazar. Ödenmemiş video yoksa aşamaya dokunmaz (tam ödeme sonrası takip elle ilerletilir); takibi olmayan kişi için takip oluşturmaz. Hata kaydı engellemez, yalnızca konsola uyarı yazar. Video atamaları yalnızca `RecordModal`'dan oluşturulur (sunucu API'leri yeni atama yazmaz); atama silme veya ödeme kaydı silme bu kontrolü tetiklemez.

**Aracı gösterimi:** Ödemenin YouTuber'dan değil aracıdan alınacağı kırmızı “Aracı: ad” rozetiyle gösterilir (`.brokerBadge`, `UnpaidVideosModal.module.css`). Aracı, atamanın `assignments.brokerId` alanından ve `team` (`role: 'broker'`) adlarından gelir (`UnpaidVideoItem.brokerId/brokerName`; silinmiş aracı “Bilinmeyen aracı”). Kapalı gruplarda da görünmesi için grup başlığında o kişinin ödenmemiş videolarındaki aracı adları (`collectBrokerNames`, `src/lib/unpaid-videos.ts`) listelenir. Bir video, ödeme kaydı YouTuber detayının Para sekmesinden videoya bağlanınca listeden kendiliğinden düşer.

İlk sürüm kısa süre atama kimliğiyle `paidAssignments: { assignmentId, coverage }[]` yazdı. Bu alan okunmaya devam eder: `resolveRecordPaidVideos` atama → video eşlemesiyle videoya çevirir (silinmiş atamalar yok sayılır). Böyle bir ödeme `RecordModal`'da düzenlenip kaydedilince bağlantılar `paidVideos`'a taşınır ve `paidAssignments` silinir. Migration gerekmez; alanı olmayan eski ödemeler bağlantısız sayılır.

Durum `buildVideoPaymentMap` ile hesaplanır: herhangi bir gelir kaydında tam bağlantı → **Ödendi** (yeşil), yalnızca kısmi → **Kısmi ödendi** (turuncu, `--accent-orange`), bağlantı yok → **Ödenmedi** (kırmızı). Tutar paylaştırılmaz; tam/kısmi elle işaretlenir. YouTuber detayının Videolar sekmesinde her atama kartında durum rozeti, sekme üstünde durum sayıları ve kalem düğmesi vardır; düğme yalnızca atamanın **notunu** kart içinde düzenler (`updateDoc` ile `assignments.note`, boş kaydetmek notu boşaltır). Video/YouTuber/aracı değişikliği takvimdeki atama düzenlemesinden yapılır. Para sekmesindeki her ödemede bağlı video adları ve ödemeyi `RecordModal` ile açan “Düzenle” düğmesi bulunur. Takvim sayfasındaki gelir kartları ve aracı detayının (`BrokerModal`) Para sekmesi bağlı video adlarını gösterir; aracı detayının Videolar sekmesi de aynı rozetleri gösterir. Tüm yazmalar istemci Firestore SDK'sıyla yapılır.

### Video atama fiyatı

Video atamalarında opsiyonel `assignments.price` (dolar, pozitif sayı, iki ondalık) satış fiyatıdır; eskiden fiyat yalnızca not alanına yazı olarak (“40$”) giriliyordu. `RecordModal` video türünde “Fiyat ($)” alanı vardır: yeni atamada boşsa alan yazılmaz, düzenlemede boşaltmak `deleteField()` ile kaldırır, geçersiz girdi kaydı durdurur. YouTuber detayının Videolar sekmesindeki düzenle (kalem) düğmesi “Fiyat ($)” ve “Not” alanlarını birlikte açar (`CalendarModal`, `saveNote`): fiyat `parsePriceInput` ile doğrulanır, boş fiyat alanı `deleteField()` ile kaldırır; ücretsiz atamada fiyat alanı yerine “Ücretsiz atama; fiyat girilmez.” yazar ve fiyata dokunulmaz. Fiyat boşken açıklamada tek dolar tutarı bulunursa “Açıklamadaki $X fiyatını kullan” kısayolu çıkar (`guessPriceFromNote` + `suggestedAmount`: `40$`, `$40`, `40 USD`, `40 dolar`, `1.500$`, `40,5$` tanınır; birden fazla tutar veya TL/€ önerilmez). YouTuber detayının Videolar sekmesindeki kartlarda fiyat, ödeme rozetinin yanında gösterilir. Takvim sayfasında (`src/app/(protected)/calendar/page.tsx`) seçili günün video atama kartlarında fiyat sağ üstte, düzenle/sil düğmelerinin solunda yeşil, küsuratsız tutar olarak (`formatUsdCompact`: `$40`; kuruş varsa `$42.50`) görünür; fiyat yoksa sarı “Fiyat yok”, ücretsiz atamada `FreeAssignmentBadge` gösterilir. Aynı sayfadaki “Bu Ay Satılan Video” kartının altında soluk “Atama tutarı: $X” satırı, görüntülenen ayda atanan videoların fiyat toplamını gösterir (`sumAssignmentPrices`; ödenenler dahil, ücretsizler hariç; fiyatı girilmemişler “· N fiyatsız” olarak yazılır). Tutar gelir gizliyken `****` olur, o ay atama yoksa satır gösterilmez. Kalan alacak değildir; “Bu Ay Gelir” ödeme kaydı tarihine göre hesaplandığından önceki ayların videolarını da içerebilir. Okuma/doğrulama `readAssignmentPrice`, form girdisi `parsePriceInput` (`src/lib/assignment-price.ts`).

**Ücretsiz (bedava verilen) atamalar:** `assignments.isFree === true` (`isFreeAssignment`). Atama silinmez; silmek `DELETE /api/assignments/[assignmentId]` ile o atamadan gelen mod erişimini geri alıp README senkronunu tetikleyeceği için bedava modlar işaretlenir. Ücretsiz atama ödenmemiş listesine (`buildUnpaidVideoGroups` → Beklenen Ödemeler) girmez; `CalendarModal` ve `BrokerModal` kartlarında ödeme rozeti yerine mavi “Ücretsiz” rozeti (`FreeAssignmentBadge`, `PaymentVideoLinks.tsx`) gösterilir, `CalendarModal` özetinde ayrıca sayılır. `RecordModal` video türünde “Ücretsiz” kutusu fiyatı kapatır; kaydetmek `isFree: true` yazar ve fiyatı kaldırır, kutuyu kaldırmak alanı siler. Ödeme kaydında videoya bağlama (`PaymentVideoPicker`) ücretsiz atamaları ayırmaz.

**Notlardan tek seferlik aktarma (kaldırıldı):** Eski notlardaki fiyatlar Ayarlar → Veri'deki `AssignmentPriceImportModal` ile `assignments.price` alanına aktarıldı ve fiyatı bilinmeyenler sahip tarafından elle girildi ya da ücretsiz işaretlendi. Ekran işlevini tamamladığı için 2026-12-14'te kaldırıldı (`buildPriceImportOverview` de silindi). Yeni atamalarda fiyat `RecordModal`'dan girilir; fiyatı olmayan ödenmemiş video Beklenen Ödemeler'de “Fiyat yok” olarak görünür.

### Müşteri videosu bağlantısı

YouTuber detayının Videolar sekmesi ve video detayının Atanan YouTuberlar bölümü, her `assignments` belgesindeki opsiyonel `customerVideoUrl` alanını ortak `CustomerVideoLink` bileşeniyle gösterir ve düzenler. Bu alan katalogdaki `youtube_videos.url` bağlantısından ayrıdır; değişiklik doğrudan ilgili atamaya yazılır ve iki ekranın mevcut Firestore dinleyicileriyle güncellenir. Boş kaydetmek alanı kaldırır; eski atamalarda alan olmayabilir. `src/lib/customer-video-url.ts` HTTPS YouTube video bağlantılarını doğrular. Kayıtlı geçerli bağlantı açılabilir veya panoya kopyalanabilir; pano başarısızlığında metin elle seçilebilir. Mevcut atama silme akışı bağlantıyı da siler; migration gerekmez.

**Apps Script otomatik eşleştirme:** Harici Apps Script (`integrations/apps-script/CustomerVideoSync.gs`, outreach Apps Script projesine ayrı dosya olarak eklenir) sahip oturumu veya Firestore erişimi olmadan yalnızca dört uçla çalışır; hepsi `Authorization: Bearer <CUSTOMER_VIDEO_SYNC_SECRET>` ister (`requireCustomerVideoSyncSecret`, `src/lib/server-auth.ts`). Anahtar tanımsız veya 32 karakterden kısaysa uçlar 503 döndürür; `CRON_SECRET` veya sahip token'ı bu uçlara erişim vermez.

- `GET /api/integrations/customer-videos/pending` salt okunur iş listesidir: sahibin `customerVideoUrl` alanı boş ve **kontrol zamanı gelmiş** atamalarını YouTuber adı/`channelUrls` (ana kanal + varsa 2. kanal; eski script sürümleri için listenin ilk elemanı ayrıca `channelUrl` olarak da verilir), katalog videosunun başlık/bağlantısı, bekleyen öneri, reddedilen video kimlikleri ve son kontrol bilgisiyle, en yeni atama önce olacak şekilde döner. `claimedVideoIdsByYoutuber` aynı YouTuber'ın başka atamalarına zaten bağlı videoları verir; `notDueCount` takvim gereği bekleyenleri sayar. `?all=1` takvimi yok sayar, `?youtuberId=` filtreler.
- Kontrol takvimi `getCheckSchedule` içindedir ve satış tarihi (`createdAt`) ile `customerVideoLastCheckedAt` alanına bakar: satıştan sonraki ilk 30 gün her gün, 30–90 gün 7 günde bir, 90–365 gün 30 günde bir; 1 yıldan eski satış yalnızca hiç kontrol edilmemişse bir kez. Satış tarihi bilinmiyorsa 30 gün. Günlük tetikleyici kaymasına 3 saat tolerans vardır.
- `POST /api/integrations/customer-videos/checked` gövdesi `{ assignmentIds: string[] }` (en fazla 200); sahibe ait atamalara `customerVideoLastCheckedAt` yazar, diğerlerini atlar. Script yalnızca kanalı başarıyla taradığı atamaları işaretler; kanal linki olmayan veya hata alan atamalar ertesi gün yeniden denenir.
- `POST /api/integrations/customer-videos` gövdesi `{ assignmentId, customerVideoUrl, confidence (0–1), matchedTitle?, reason? }`. Karar `src/lib/customer-video-sync.ts` içindeki `decideCustomerVideoUpdate` ile transaction içinde verilir: dolu `customerVideoUrl` asla değiştirilmez (`ALREADY_SET`); `customerVideoRejectedIds` içindeki video kabul edilmez (`PREVIOUSLY_REJECTED`); güven `CUSTOMER_VIDEO_AUTO_THRESHOLD` (varsayılan 0,85) ve üstündeyse bağlantı kanonik `watch?v=` biçiminde yazılır, `customerVideoSource: 'auto'` ve `customerVideoMatch` eklenir, bekleyen öneri silinir (`AUTO_SET`); eşik altındaysa `customerVideoSuggestion` kaydedilir (`SUGGESTED`), mevcut öneri yalnızca daha yüksek güvenli bir öneriyle değişir (`DUPLICATE_SUGGESTION`). Video karşılaştırması YouTube video kimliğiyle yapılır. Yazmalar `audit_logs` içine `CUSTOMER_VIDEO_AUTO_SET` / `CUSTOMER_VIDEO_SUGGESTED` olarak kaydedilir.
- `POST /api/integrations/customer-videos/reject` gövdesi `{ assignmentId, videoId }`; sahibin Telegram'daki “yanlış, kaldır” butonu içindir. Karar `decideCustomerVideoRejection` ile transaction içinde verilir: video `customerVideoRejectedIds` listesine eklenir (en fazla `MAX_REJECTED_VIDEO_IDS` = 100, en eskiler düşer); atamadaki bağlantı bu videoysa `customerVideoUrl`, `customerVideoSource` ve `customerVideoMatch` silinir (`REMOVED`), bağlantı farklı bir videoysa (ör. sonradan elle girilmiş) ona dokunulmaz (`REJECTED`); aynı videonun bekleyen önerisi de silinir; tekrar basmak değişiklik yapmaz (`ALREADY_REJECTED`). Ret listesi yalnızca otomatik akışı engeller; sahip aynı videoyu panelden elle girebilir. `CUSTOMER_VIDEO_REJECTED` audit kaydı yazılır.
- Apps Script akışı: iş listesini alır, YouTuber'a göre gruplar, her kanalın (`cvsChannelUrls_`: `channelUrls`, yoksa `channelUrl`) yükleme listesini satıştan 2 gün öncesine kadar okur (kanal başına en fazla 200 yükleme ve OpenAI'ye en fazla 60 aday; adaylar birleştirilip tekilleştirilir ve yayın tarihine göre sıralanır; kanal linki → uploads playlist eşlemesi 6 saatlik `CacheService` önbelleğinde tutulur; çözümlenemeyen kanal raporlanır, diğer kanal varsa tarama sürer), reddedilen/başka atamaya bağlı videoları eler, aynı YouTuber'a satılan videoları tek OpenAI çağrısında eşleştirir (outreach AI incelemesiyle aynı biçim: Responses API, katı JSON şeması, varsayılan model `gpt-6-luna`); 0,5 altındaki güvenleri göndermez, satıştan önce yüklenen videoyu kabul etmez ve bir videoyu tek atamaya bağlar. `cvsDryRun` yazma yapmadan kararları loglar; `cvsInstallDailyTrigger` günlük tetikleyiciyi kurar. Her günlük çalışmadan sonra Telegram'a özet gider; otomatik yazılan her link için `cvsx:<assignmentId>:<videoId>` verili bir “❌ yanlış, kaldır” butonu eklenir. Butonu outreach projesindeki Telegram yoklaması (`baiHandleTelegramUpdate_`, dakikada bir) `cvsHandleRejectCallback_` fonksiyonuna yollar; yetki `baiAuthorized_` ile kontrol edilir, reject ucu çağrılır, buton mesajdan silinir ve sonuç yanıt olarak yazılır. Projenin ortak `LockService` kilidi outreach işleriyle paylaşıldığından kullanılmaz; eşzamanlı çalışmayı `cvs_lease_until` Script Property kiralaması (7 dk) engeller. Gerekli Script Properties: `CUSTOMER_VIDEO_SYNC_SECRET`, `OPENAI_API_KEY`; opsiyonel `OPENAI_MODEL`, `YOUTUBE_API_KEY` (yoksa outreach `CONFIG.YOUTUBE_API_KEY`, o da yoksa YouTube gelişmiş hizmeti), `BLUMECORE_BASE_URL`. Canlı kurulum: blumeplugins hesabındaki “Youtuber Outreach” Apps Script projesinde `CustomerVideoSync.gs`; tetikleyici her gün ~10:00.
- **Paneldeki öneri onayı:** Eşik altındaki öneriler (Telegram özetindeki “onay bekleyen öneri”) iki yerde görünür: YouTubers sayfası başlığındaki **Onay Bekleyen Videolar (N)** düğmesi (`src/components/CustomerVideoSuggestionsModal.tsx`; sayı ve liste `listPendingSuggestions` ile bağlantısı boş + geçerli `customerVideoSuggestion` olan atamalardan, en yeni öneri önce) ve her atama kartındaki `CustomerVideoLink` içinde `CustomerVideoSuggestionReview` kutusu. “Onayla” `decideSuggestionApproval` kararıyla bağlantıyı kanonik biçimde yazar, `customerVideoSource: 'approved'` ve `customerVideoMatch` ekler, öneriyi siler; dolu bağlantının üzerine yazmaz (`ALREADY_SET`, eskimiş öneri temizlenir), öneri değişmişse yazmaz (`STALE`). “Yanlış, reddet” `decideCustomerVideoRejection` ile videoyu `customerVideoRejectedIds` listesine ekler ve öneriyi siler; panelden ret kayıtlı bağlantıya dokunmaz. İkisi de istemci Firestore SDK'sıyla transaction içinde çalışır (`src/lib/customer-video-review.ts`); audit kaydı yazılmaz. Elle kayıt (`CustomerVideoLink`) dolu bağlantıda `customerVideoSource: 'manual'` yazar, `customerVideoMatch` ve bekleyen öneriyi siler; boş kayıt bağlantı, kaynak ve eşleşme alanlarını kaldırır.
- Henüz yapılmadı: otomatik yazılan bağlantılar için panelde “Otomatik” rozeti ve panelden otomatik bağlantıyı reddetme (bu yalnızca Telegram butonu → reject ucuyla yapılır).

YouTuber detayında her atama, başlık ve tarihiyle sınırları belirgin bir kartta gösterilir; müşteri bağlantısı kartın içindeki ayrı yüzeyde bulunur. Katalog bağlantısı “Orijinal videoyu izle” olarak adlandırılır ve müşteri videosundan ayrılır. Dar ekranda tarih gerektiğinde alt satıra geçer.

Aracı detayının (`BrokerModal`) Videolar sekmesinde geçerli `assignments.customerVideoUrl` bulunan atamalarda “Müşteri videosu” bölümü ve YouTuber'ın videosunu açan “Videoya git” bağlantısı görünür. Bölüm katalog kaydı silinmiş olsa da gösterilir. Müşteri bağlantısı boş veya geçersizse atama kartı bağlantısız kalır. Atama değiştiğinde bağlantı mevcut Firestore dinleyicisinden güncellenir.

### Görsel tema

Tarayıcı sekmesi ikonu `src/app/icon.png` dosyasıdır (Blume Plugins sitesindeki 128×128 PNG logo); Next.js bunu `<link rel="icon">` olarak otomatik ekler. Varsayılan Next/Vercel `favicon.ico` kaldırıldı.

Arayüz sabit koyu temayı kullanır (`src/app/globals.css` içinde `color-scheme: dark`). Ortak renk rolleri CSS değişkenleriyle tanımlıdır: antrasit zemin `--bg-color` (`#1E1E24`), koyu gri kart `--bg-card` (`#282D2D`), açık metin `--text-primary`, ikincil açık gri metin `--text-secondary` ve başlık/seçim vurgusu için nane yeşili `--accent-primary` (`#B5E4D0`). Beyaz yazılı birincil düğmeler `--action-green` (`#3A805F`), yıkıcı düğmeler `--action-red` kullanır; açık vurgu rengini bu düğmelerin zemininde kullanma. `--accent-primary-soft` koyu yeşil vurgu yüzeyidir. Hata, bilgi ve uyarı metinleri için ayrı açık renk rolleri vardır. Sayfa/modalların CSS Modules dosyaları ile bazı TSX satır içi stillerinde bu tokenlar kullanılır; yalnızca `globals.css` değiştirilerek bütün ekranın rengi doğrulanmış sayılmaz.

Takip aşamalarının kayıtlı özel renkleri arka plan/kenarlık tonunu belirler; `getStatusStyle` koyu yüzeyde okunabilirlik için aşama metnini ortak açık metin rengine bağlar. Yeni aşama renkleri `StatusesModal` içindeki açık tonlu paletten seçilir; kayıtlı eski renkler değiştirilmez. `src/app/page.module.css` yönlendirme sayfasınca kullanılmayan eski şablon stilidir; aktif tema kaynağı değildir.

## 3. Veri ve sunucu sınırları

Sayfaların önemli bir kısmı `onSnapshot` ile Firestore'dan canlı veri dinler ve bazı CRUD işlemlerini doğrudan tarayıcı SDK'sıyla yapar. Dolayısıyla her ekran değişikliği bir API değişikliği değildir. Mod senkronizasyonu, oyuncu yönetiminin API akışı ve ilişkili silmeler sunucu tarafında da iş kuralları uygular.

`src/lib/minecraft-players.ts` ortak tip/UUID doğrulamasını ve tarayıcının salt okunur oyuncu aboneliğini içerir. `MinecraftPlayersTab` yazmaları `authenticatedFetch` ile oyuncu API'lerine gider. `firestore.rules` istemciyi kullanılan üst düzey koleksiyon ve işlemlerle sınırlar. Mod, oyuncu ve erişim verileri tarayıcıda salt okunur. Denetim kayıtları, kuyruk, çalışma geçmişi ve erişim olayları Firebase Admin'e ayrılmıştır.

| Firestore koleksiyonları | Rolü ve model kaynağı |
| --- | --- |
| `youtubers`, `groups` | YouTuber ve grupları; katalog/ana sayfa içindeki tipler ve sorgular. `youtubers.channelUrl` ve opsiyonel `youtubers.secondChannelUrl` kanal linkleridir. `youtubers.discordId` opsiyonel metindir; uzun sayısal kimlikler sayıya çevrilmez. Opsiyonel `youtubers.discordExportExcluded: true` kişiyi Discord export'unun kalıcı gönderme listesine alır (yalnızca `true` geçerlidir). Eski kayıtlarda alan bulunmayabilir |
| `followups`, `statuses` | Takip, not ve aşamalar; ana sayfa, `StatusesModal`, `src/lib/statuses.ts` |
| `pendingPayments` | Eski manuel bekleyen ödemeler; 2026-12-14'ten beri uygulama okumaz/yazmaz. Belgeler silinmedi; Beklenen Ödemeler otomatik hesaplanır |
| `user_settings` | Sahip UID'siyle anahtarlanan `showIncomeTotals` ayarı; mevcut alan adı korunur ve takvimdeki bu ay/genel gelir ile gider toplamları ve aylık atama tutarı yalnızca değer `true` ise gösterilir |
| `team`, `records` | Ekip/aracı bilgileri ve gelir/gider kayıtları; ekip/takvim sayfaları, `RecordModal`. Gelir kayıtlarında opsiyonel `paidVideos` ve eski `paidAssignments` (bkz. Ödemeye video bağlama) |
| `youtube_videos`, `assignments` | Videolar ve YouTuber video atamaları; video/takvim sayfaları. `assignments.price` opsiyonel dolar cinsinden satış fiyatıdır (sayı); `assignments.isFree: true` bedava verilen atamadır (bkz. Video atama fiyatı). `assignments` opsiyonel müşteri videosu alanları: `customerVideoUrl`, `customerVideoSource` (`auto` / `approved` / `manual`), `customerVideoMatch`, `customerVideoSuggestion`, `customerVideoRejectedIds`, `customerVideoLastCheckedAt` (bkz. Müşteri videosu bağlantısı) |
| `minecraft_players`, `youtuber_minecraft_players` | Ortak oyuncu kimliği ve YouTuber ile ilişkisi; `src/lib/minecraft-players.ts` ve oyuncu API'leri |
| `globalMinecraftPlayers` | Aktif global oyuncular; `src/lib/global-players.ts`; yerleşik gerekli oyuncularla birleştirilir |
| `mod_projects`, `video_mod_projects` | Mod yapılandırması ve video–mod bağlantıları; `src/lib/mods/types.ts`. Yeni bağlantılar video başına tek moddur (`linkModToVideo`); eski kayıtlarda birden fazla bağlantı kalmış olabilir |
| `youtuber_mod_access`, `mod_access_events` | Erişim, kaynakları, manuel kararlar ve erişim olayları; `src/lib/mods/types.ts` |
| `github_sync_jobs`, `github_sync_runs` | Kalıcı işler ve çalışma sonuçları; `src/lib/mods/types.ts`, `src/lib/mods/mod-service.ts` |
| `auth_revocations` | Sahip UID’siyle anahtarlanan sunucu kaydı. `revokeTime` saniye cinsinden, Firestore kuralları ID tokenının `auth_time` değerini bununla karşılaştırır |
| `audit_logs` | Oyuncu/depo/mod işlemlerinin denetim kaydı; `src/lib/audit-log.ts` |

Video kataloğunda ekleme, URL düzenleme ve bağlantı gösterimi `src/lib/customer-video-url.ts` içindeki HTTPS YouTube video doğrulamasını kullanır. Eski geçersiz bağlantılar tıklanabilir olarak gösterilmez.

Koleksiyon adlarında büyük/küçük harf önemlidir (`pendingPayments`, `globalMinecraftPlayers`). Tarih biçimleri tüm koleksiyonlarda aynı değildir: mod tipleri milisaniye sayıları kullanırken bazı istemci akışları Firestore Timestamp/Date dönüştürür. Değiştirdiğin alanın okuyan ve yazan tarafını birlikte incele. Sorgu değişikliklerinde `firestore.indexes.json` dosyasını kontrol et.

## 4. Kritik iş akışları

### Oturum ve tek sahip modeli

Giriş ekranı Firebase kimlik doğrulamasından sonra `src/app/api/auth/session/route.ts` üzerinden 12 saatlik `__session` çerezi oluşturur. Firebase ID tokenı iptal kontrolünden geçmeli ve Firebase girişi son 5 dakika içinde yapılmış olmalı. `src/app/(protected)/layout.tsx` çerezin iptalini, yaşını ve sahip kimliğini denetler. Ayarlar’daki tüm cihazlardan çıkış, `src/lib/session-revocation.ts` ile önce Firestore erişim eşiğini kaydeder, ardından Firebase tokenlarını iptal eder. Giriş temizliği aynı ucu Bearer olmadan çağırıp tarayıcı çerezini temizler.

`requireOwnerUser` doğrulanmış UID'yi `ADMIN_FIREBASE_UID` ile karşılaştırır ve eksik yapılandırmada erişimi reddeder. Yönetim yazmaları iptal kontrolü yapılan Firebase Bearer tokenı gerektirir. Oturum çerezi salt okunur yönetim API isteklerinde de kabul edilir. `authenticatedFetch` token ekler ve normal uçlarda 401 olursa bir kez yeniler. Oturum POST ve DELETE işlemlerinde tam origin kontrolü, gövdeli API işlemlerinde JSON içerik türü ve nesne kontrolü `src/lib/request-security.ts` içindedir. Firestore ve Storage kurallarındaki sabit UID, ilgili ortamın sunucu sahibiyle eşleşmelidir.

`next.config.ts` API yanıtlarına `private, no-store`, sayfalara çerçeveleme, MIME ve referrer korumaları ekler. Script CSP’si `Report-Only` modundadır.

### Mod oluşturma ve ilk senkronizasyon

`ModModal` → `/api/mods/test-connection` veya `/api/mods/provision-repository` → `/api/mods`.

- Mod ID, GitHub repo adı olarak kullanılır; `canonicalModKey` küçük harfle eşleştirmeyi sağlar. Owner sunucuda `GITHUB_ALLOWED_OWNER` üzerinden seçilir; allowlist yolu `README.md` olur. Başlangıç branch'i `main`, kayıt sırasında bulunursa deponun varsayılan branch'idir.
- Mevcut aktif mod sessizce üzerine yazılmaz. Eski arşiv kaydı varsa `STALE_ARCHIVED_RECORD` yanıtı ve temizleme akışı vardır.
- Depo oluşturma istemcisi public repo ve `auto_init` kullanır; dönen README doğrulanır. Mod ekleme ve repo oluşturma akışlarını ayrı ayrı incele.
- Normal mod oluşturma route'u, mod belgesini ve `INITIAL_SYNC` işini aynı Firestore transaction'ında oluşturur. `prepareSyncJobInTx` okumaları hazırlar, `applySyncJobInTx` yazma aşamasıdır.
- Depo oluşturma/bağlama mantığı `ensureModProjectForKey` (`src/lib/mods/mod-provisioning.ts`) içindedir; `/api/mods/provision-repository` ve `/api/videos/quick-add` bunu paylaşır. Mod kaydı varsa korunur (arşivliyse `STALE_ARCHIVED_RECORD`); yoksa `provisionGitHubRepository` depoyu oluşturur, depo zaten varsa bağlar, ardından mod kaydı ve `INITIAL_SYNC` işi tek transaction'da yazılır ve iş `after()` ile denenir. Aynı mod ID için bellek içi kilit ve kullanıcı başına dakikada 5 oluşturma sınırı vardır (provision route sınırı istek başında, quick-add yalnızca GitHub'a gitmeden önce uygular). `REPOSITORY_PROVISION_ATTEMPT` denetim kaydı artık yalnızca GitHub'a gidilecekse yazılır.

### Video ekleme + proje ID (otomatik mod/depo)

Videolar sekmesindeki ekleme kartında link alanının altında opsiyonel “Proje ID” alanı vardır (ör. `MobsAreStructures`). Boşsa eski akış çalışır (birden fazla link, istemci SDK'sıyla `youtube_videos` ekleme). Doluysa tek link kabul edilir ve `POST /api/videos/quick-add` `{ url, modKey }` çağrılır: link HTTPS YouTube olarak doğrulanır; aynı YouTube video kimliği katalogda varsa yeni kayıt açılmaz, mevcut video kullanılır (mevcut video başka bir moda bağlıysa GitHub'a gidilmeden `VIDEO_ALREADY_HAS_MOD` 409). Yeni video için başlık/küçük resim sunucuda YouTube oEmbed'den alınır (alınamazsa 422, hiçbir şey yazılmaz). Sonra `ensureModProjectForKey` modu hazırlar (depo yoksa oluşturur, varsa bağlar), video Admin SDK ile eklenir ve `linkModToVideo` ile moda bağlanır. Yanıt mesajı hangi adımların yapıldığını söyler; kuyruğa alınan README senkronizasyonu GitHub'a yazıldığı anlamına gelmez. Bu akış videoya YouTuber ataması veya mod erişimi oluşturmaz.

### Video başına tek mod

`linkModToVideo` (`src/lib/mods/video-mod-link.ts`) video, mod ve videonun mevcut bağlantılarını transaction içinde okur; karar `decideVideoModLink` ile verilir: aynı mod bağlıysa yeni kayıt açılmaz, başka mod bağlıysa `VIDEO_ALREADY_HAS_MOD` (409) döner. `POST /api/videos/[videoId]/mods` bunu kullanır. `VideoDetailModal` “Bağlı Mod” bölümünde mod bağlıyken “Mod Bağla” düğmesini gizler; değiştirmek için önce “Kaldır” (bağlantı silme + `recalculateCascadeAccess`) gerekir. Eski kayıtlarda birden fazla bağlantı varsa uyarı gösterilir, otomatik silinmez. Video kartı bağlı modun adını gösterir.

### Video atama, erişim ve oyuncu değişiklikleri

`RecordModal` video atamasını `assignments` koleksiyonuna yazar; otomatik mod izni seçiliyse `/api/videos/[videoId]/assign-access`, `handleVideoAssignmentModAccess` çağırır. Video–mod bağlantıları `video_mod_projects` üzerinden bulunur.

Erişim modeli yalnızca tek bir boolean değildir: `status`, `manualDecision` (`NONE`, `FORCE_ALLOW`, `FORCE_DENY`) ve `grantSources` birlikte değerlendirilir. Manuel erişim endpoint'i ile otomatik atama/silme akışını birlikte oku; farklı video atamalarından gelen erişim kaynakları olabilir.

Oyuncu ekleme/düzenleme/silme route'ları `syncActiveModsForYoutuberChange` ile ilgili aktif modların senkronizasyonunu tetikler. UUID normalizasyonu, ortak oyuncu kaydı, YouTuber ilişkisi, aktiflik ve birincil oyuncu ayrımını koru. Normal ilişki silme, ortak `minecraft_players` kimliğinin silinmesiyle aynı şey değildir.

### GitHub README senkronizasyonu

`createOrCoalesceSyncJob` → `processSyncJob` → `buildDesiredUuidState` → `getRepositoryFile` → `renderManagedReadme` → gerekirse `updateRepositoryFile` → iş/çalışma sonucu kaydı.

- Beklenen UUID kümesi; global oyuncular, modun `manualProtectedUuids` listesi ve erişimi aktif YouTuber'ların aktif oyuncularından hesaplanır. Yerleşik Global Blume oyuncusu, `globalMinecraftPlayers` boş olsa da global oyuncu sağlayıcısından gelir.
- Normal renderer, `<!-- BLUMECORE-MANAGED-START -->` / `<!-- BLUMECORE-MANAGED-END -->` arasını yönetir. Legacy içerik korunur; legacy'de zaten olan UUID managed bölüme tekrar yazılmaz; bozuk/eksik/tekrarlı marker'lar hata üretir.
- İşler transaction ile alınır; bekleyen/çalışan işler birleştirilebilir. Durumlar `PENDING`, `RUNNING`, `SUCCESS`, `FAILED`, `CANCELLED` olabilir. Sonuç kaydı ayrıca `NO_OP` veya `NO_ACTIVE_PLAYERS` olabilir; kesin tipler `src/lib/mods/types.ts` içindedir.
- İstek sonrası `after()` ile tetiklenen yollar ve cron vardır. Kuyruk kaydı oluşması GitHub commit'inin tamamlandığını göstermez; hata/retry davranışını koddan ve gerçek çalışmadan doğrula.
- `legacy-migration` endpoint'i normal sync'ten farklı olarak legacy UUID'leri sınıflandırıp taşıma işlemi yapar; varsayılanı önizlemedir (`preview !== false`). Yetki kaldırıldıktan sonra legacy UUID'nin kalması normal sync'in koruma davranışından kaynaklanabilir.

### Silme, arşivleme ve bağlı erişimlerin yeniden hesaplanması

- YouTuber, video ve assignment silmelerinin kendi sunucu route'ları vardır. `src/app/api/lifecycle/cascade-sync/route.ts` ve `recalculateCascadeAccess` ek yeniden hesaplama giriş noktalarıdır. İlgili route'u incelemeden tüm silmeleri tek fonksiyonun yönettiğini varsayma.
- `archiveModProject`: README managed bölümünü boşaltmayı dener; `ARCHIVING` → `ARCHIVED` veya `ARCHIVE_FAILED`. Legacy içerik normal renderer kurallarıyla korunur.
- `restoreModProject`: modu aktifleştirir ve beklenen güncel durumu senkronize etmeyi dener.
- `deleteModProject`: uygulamadaki mod kaydını, bağlantılarını, erişim/iş/çalışma kayıtlarını temizler; çalışan işleri `CANCELLED` olarak işaretler. GitHub reposuna veya README'ye silme/yazma isteği yapmaz.
- `/api/mods/cleanup-archived`: GET önizleme, POST temizleme (`confirm: true`) akışıdır.

## 5. API dizinlerini bulma

Route dosyalarında dışa aktarılan HTTP fonksiyonları gerçek sözleşmedir; istek/yanıt değişikliğinde çağıran bileşeni de oku.

| Dizin / route dosyası | Görevi |
| --- | --- |
| `src/app/api/auth/session/route.ts` | GET oturum kontrolü, POST oturum oluşturma, DELETE çıkış |
| `src/app/api/mods/route.ts`, `src/app/api/mods/[modId]/route.ts` | Liste/oluşturma ve tek mod okuma/güncelleme/silme |
| `src/app/api/mods/[modId]` | `access`, `sync`, `drift-check`, `legacy-uuids`, `legacy-migration`, `archive`, `restore` |
| `src/app/api/mods` | Ek uçlar: `test-connection`, `provision-repository`, `global-backfill`, `cleanup-archived` |
| `src/app/api/videos/[videoId]` | Video silme, `mods` bağlantıları (video başına tek mod), `assign-access` |
| `src/app/api/videos/quick-add/route.ts` | POST link + opsiyonel proje ID: video ekleme/yeniden kullanma, depo/mod hazırlama, video–mod bağlantısı |
| `src/app/api/youtubers` | Liste, YouTuber silme; `minecraft-players`, `active-mods-count`, `sync-mods` |
| `src/app/api/assignments/[assignmentId]/route.ts` | Atama silme ve ilgili erişim güncellemeleri |
| `src/app/api/lifecycle/cascade-sync/route.ts` | Bağlı erişimleri yeniden hesaplama |
| `src/app/api/jobs` | `process` (sahip veya cron), `retry` (sahip) |
| `src/app/api/cron/github-sync/route.ts` | GET; yalnızca cron secret ile kuyruk işleme |
| `src/app/api/integrations/customer-videos` | Apps Script müşteri videosu entegrasyonu: `pending` (GET iş listesi), kök route (POST eşleşme bildirimi), `checked` (POST kontrol zamanı), `reject` (POST yanlış eşleşmeyi kaldır/engelle); yalnızca `CUSTOMER_VIDEO_SYNC_SECRET` ile |
| `src/app/api/account/delete/route.ts`, `src/app/api/user/delete/route.ts` | Hesap silme devre dışı; tanımlı metotlar 405 döndürür |

## 6. Çalıştırma ve doğrulama

Komutları depo kökünde çalıştır. Bu tablonun varlığı kontrollerin geçmiş olduğu anlamına gelmez; çalıştırılan kontrollerin sonucu geliştirme kaydına yazılır.

| Komut | Amaç / sınır |
| --- | --- |
| `npm ci` | Lockfile'a göre bağımlılık kurulumu |
| `npm run dev` | Yerel Next.js geliştirme sunucusu |
| `npm run lint` | ESLint; mevcut config `tests` dizinini hariç tutar |
| `npx tsc --noEmit --incremental false` | Tip kontrolü; `.tsbuildinfo` yazmadan |
| `npm test` | `tsx --test tests/*.test.ts`; Node test runner |
| `node_modules/.bin/tsx --test tests/readme-sync.test.ts` | Tek hedefli test örneği; dosyayı ilgili testle değiştir |
| `npm run test:emulator` | Firestore kuralları ve transaction/outbox testleri; script macOS JDK 21 yoluna bağlıdır, Firebase CLI/Java gerekir |
| `npm run build` / `npm start` | Üretim derlemesi / derlemeyi çalıştırma; layout `next/font/google` ile font kullanır |

Emülatör testleri `127.0.0.1:8080` açık değilse atlanır. `npm test` sonucundaki atlamaları gerçek Firestore doğrulaması olarak raporlama. Bazı domain/kuyruk/UI testleri davranışın bellek içi simülasyonunu yapar; bütün route handler'larını veya gerçek React ekranını çalıştırmaz. UI değişikliği ilgili ekran üzerinden de kontrol edilmelidir.

| Değişen alan | İlgili test dosyaları (`tests` altında) |
| --- | --- |
| Oturum / sahip kontrolü | `single-owner-auth.test.ts`, `protected-layout.test.ts` |
| Minecraft doğrulama / oyuncu değişikliği | `minecraft-players.test.ts`, `player-sync-propagation.test.ts` |
| Erişim / ilişkili yaşam döngüsü | `mod-domain-access.test.ts`, `mod-lifecycle-propagation.test.ts` |
| README parse/render | `readme-sync.test.ts` |
| GitHub istemcisi / repo oluşturma | `github-client.test.ts`, `repo-provisioning.test.ts` |
| Kuyruk / Global Blume / ilk sync | `sync-job-queue.test.ts`, `global-blume-initial-sync.test.ts` |
| Kalıcı silme / arşiv temizleme | `mod-delete-and-cleanup.test.ts` |
| UI olayları / yanlışlıkla backfill tetikleme | `ui-event-regression.test.ts` (simülasyon) |
| Arama eşleştirmesi / Türkçe I çeşitleri | `search.test.ts` |
| Video detayı fiyat/ödeme durumu ve kazanılan tutar | `video-earnings.test.ts` (React/Firestore çalıştırmaz) |
| Discord export, ülke gruplaması/seçimi, eski müşteri ve Discord'suz ülke gizleme, kalıcı gönderme listesi varsayılan seçimi, tekilleştirme, uzun kimlikler | `discord-contacts.test.ts` (metin üretimi; React/Firestore/clipboard etkileşimi çalıştırmaz) |
| Follow Ups özel aşama tanıma, ödeme bekleniyor için takip seçimi | `follow-up-statuses.test.ts` (Firestore yazımı `syncFollowUpPaymentPending` test edilmez) |
| Müşteri videosu bağlantısı / Apps Script entegrasyonu | `customer-video-url.test.ts`, `customer-video-sync.test.ts` (karar mantığı, panel öneri onayı ve bekleyen öneri listesi, kontrol takvimi, anahtar doğrulama ve route ön kontrolleri; gerçek Firestore transaction'ını ve Apps Script'i çalıştırmaz) |
| Video atama fiyatı / notlardan fiyat tahmini | `assignment-price.test.ts` (ayrıştırma, sınıflandırma, ücretsiz işareti; React/Firestore çalıştırmaz) |
| Video başına tek mod kararı | `video-mod-link.test.ts` (`decideVideoModLink`; transaction ve route'lar çalıştırılmaz) |
| Ödeme–video bağlantısı ve ödeme durumu | `payment-links.test.ts` (doğrulama ve durum hesabı; React/Firestore çalıştırmaz) |
| Beklenen ödemeler (ödenmemiş videolar) | `unpaid-videos.test.ts` (gruplama/filtreleme, fiyat toplamları, fiyatsız sayısı, aracı adları; React/Firestore çalıştırmaz) |
| Gerçek Firestore kuralları / transaction | `emulator-firestore-rules-and-outbox.test.ts` |

Yalnızca belge değiştiğinde kaynak yolları, bağlantılar ve `git diff --check` kontrolü yeterlidir. Kod değişikliğinde ilgili testleri, lint/tip kontrolünü; derleme, UI veya emülatör kontrolünü de değişikliğin etkisine göre seç.

## 7. Yapılandırma ve mevcut belgeler

Değerleri buraya kopyalama. Kaynak kodun kullandığı değişkenler:

- Tarayıcı Firebase: `NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`, `NEXT_PUBLIC_FIREBASE_PROJECT_ID`, `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`, `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`, `NEXT_PUBLIC_FIREBASE_APP_ID`.
- Sunucu Firebase: `FIREBASE_ADMIN_PROJECT_ID`, `FIREBASE_ADMIN_CLIENT_EMAIL`, `FIREBASE_ADMIN_PRIVATE_KEY`; project ID için kodda `NEXT_PUBLIC_FIREBASE_PROJECT_ID` / `FIREBASE_PROJECT_ID` fallback'leri de vardır.
- Sahip ve görev doğrulaması: `ADMIN_FIREBASE_UID`, `CRON_SECRET`.
- Apps Script müşteri videosu entegrasyonu: `CUSTOMER_VIDEO_SYNC_SECRET` (en az 32 karakter; yoksa uçlar kapalı), opsiyonel `CUSTOMER_VIDEO_AUTO_THRESHOLD` (0 < değer ≤ 1, varsayılan 0,85).
- GitHub: `GITHUB_TOKEN`, `GITHUB_ALLOWED_OWNER`, `GITHUB_API_VERSION`; varsayılanlar `src/lib/github/client.ts` içindedir.
- `SESSION_ALLOWED_ORIGINS`: Ek alan adları için virgülle ayrılmış tam origin listesi. Varsayılan Production alanı ve Vercel sistem URL'leri kodda tanınır. Yerelde loopback kabul edilir.
- Vercel ortamında `MOCK_AUTH` tanımlıysa derleme durur. Testler Firebase Admin metotlarını test sürecinde taklit eder.
- Preview erişimi için Vercel Authentication kullanılır. Preview erişimi açılacaksa ayrı Firebase projesi ve GitHub kimliğiyle kurulur. Production’a ait tarayıcı Firebase ayarları Production kapsamına taşınmalıdır.

`firebase.json`, `firestore.rules`, `firestore.indexes.json`, `storage.rules` Firebase yapılandırmasını; `vercel.json` cron tanımını tutar. Yerel `.env*`, `.vercel`, `.next`, `node_modules`, loglar ve derleme çıktıları proje hafızasının kaynağı değildir.

- [README](../README.md): geliştirme başlangıcı ve production deployment kontrol listesi.
- [GitHub mod sync kurulumu](github-mod-sync-setup.md): operasyonel kurulum; ilk sürümdeki form/izin anlatımını güncel route'larla karşılaştır.
- [Mod sync migration](migrations/github-mod-sync-migration.md) ve [oyuncu migration](migrations/minecraft-players-migration.md): ilk şema eklemelerinin tarihsel bağlamı; güncel model için kod/tipleri kullan.

## 8. Bilinen sınırlamalar ve yeniden incelenecek noktalar

İlk kaynak incelemesinde görülen ve henüz çözümlenmemiş noktalar:

- Migration belgelerindeki çok kiracılı güvenlik anlatımı mevcut tek sahip kurallarıyla uyuşmaz. Eski mod şeması yeni `lifecycleStatus`, `grantSources` ve iptal edilen işler gibi alanları tam kapsamaz.
- GitHub kurulum rehberindeki elle owner/repo/branch girme anlatımı güncel mod oluşturma route'uyla aynı değildir. Repo oluşturma istemcisindeki izin açıklaması `Administration` iznini de içerir; salt README güncellemesiyle repo oluşturma gereksinimlerini karıştırma.
- `processPendingJobs`, tekrar zamanı gelen `FAILED` işleri `processSyncJob` fonksiyonuna iletir; `processSyncJob` iş alma aşaması yalnızca `PENDING` veya süresi geçmiş `RUNNING` kabul eder. Otomatik başarısız iş retry akışını çalışıyor varsayma; ilgili görevde doğrula.
- Tiplerde yaşam döngüsü için `resolveModLifecycleStatus` vardır, ancak bazı sync yolları hâlâ `isActive` / `isArchived` alanlarını doğrudan okur. Yaşam döngüsü değişikliğinde eski/yeni alanları kullanan çağıranları birlikte kontrol et.

Bu maddeler çözüldüğünde ilgili açıklamayı güncelle/kaldır, çözümü ve doğrulamayı geliştirme kaydına yaz. Yeni gözlemi doğrulanmış hata, çıkarım veya henüz doğrulanmamış şüphe olarak açıkça nitele.
