# Git Orchestrator — Geliştirme Kontrol Listesi

**Hedef:** Tam kapsamlı 1.0.0 kararlı sürüm.  
**Durum:** Uygulanacak çalışma planı; hiçbir kutu tamamlanmış ürün veya başarılı test beyanı değildir.  
**Kaynak:** Ana uygulama raporu, Bölüm 5, 23–29.  
**İzlenebilirlik:** [Gereksinim matrisi](gereksinim-izlenebilirlik.csv).

Her iş paketine sorumlu ve tahmini efor, WP-01 sonuçlarından sonra atanır. Kutular yalnız uygulama ve ilgili kanıt incelendikten sonra işaretlenir. Kapanış kaydına kaynak commit, test/inceleme sonucu, karar kaydı ve açık sınırlamalar eklenir. Bir gereksinimin birden fazla pakette yer alması kısmi sorumluluk veya sonraki doğrulamayı belirtir; tek paketin bitmesi gereksinimin tamamlandığı anlamına gelmez.

## WP-01 — Teknik doğrulama ve sözleşmeler

**Bağımlılık:** Yok.  
**Gereksinimler:** FR-26; NFR-04, NFR-05, NFR-06, NFR-07.  
**Amaç:** Riskli platform ve Git davranışlarını uygulama başlamadan somutlaştırmak.  
**Çıktı:** Çalışan teknik denemeler, destek matrisi, minimum sürüm kararı ve ADR'ler.  
**Kapı:** Remote host, kimlik doğrulama, grafik, interactive rebase ve süreç iptalinin uygulanabilirliği kanıtlanmış olmalı.

- [ ] Public VS Code API, bağımsız GitExecutor ve opsiyonel `vscode.git` adaptörü sınırlarını kaydet.
- [ ] Yerel, WSL2, Remote SSH ve Dev Container denemelerinde kullanılan Git/host bağlamını doğrula.
- [ ] Graph ve interactive rebase prototipleriyle veri sözleşmesini ve destek sınırlarını belirle; helper için ayrı Node kurulumu gerektirmeyen host launcher'ını doğrula.
- [ ] Minimum/güncel Git ve VS Code adaylarını, işletim sistemi/mimari matrisini ve test araçlarını sabitle.
- [ ] Trust gate, yerel veri ilkesi, gizlilik ve sürümlü mesaj sözleşmelerini ADR olarak kaydet.

## WP-02 — Repo kimliği ve keşif

**Bağımlılık:** WP-01.  
**Gereksinimler:** FR-01, FR-02, FR-03; NFR-01.  
**Amaç:** Doğru repository ve worktree üzerinde çalışma bağlamı oluşturmak.  
**Çıktı:** Keşif, gruplama, kimlik kaydı, durum snapshot'ları ve izleyiciler.  
**Kapı:** Aynı kaynak iki kez eklenmemeli; nested repo ve linked worktree hedefleri karışmamalı.

- [ ] Workspace ve açıkça seçilmiş klasör keşfine derinlik/süre bütçesi ekle.
- [ ] Host, `commonDir` ve worktree kimliklerini ayır; `.git` dosyası/dizini ve bare repository'nin worktree içermemesi durumlarını doğrula.
- [ ] Gruplar, sabitleme, filtre ve aramayı yeniden açılışta koru.
- [ ] Staged/unstaged/untracked/conflict durumlarını, veri yaşını ve upstream yokluğunu ayrı göster.
- [ ] Repo değişimi ve geciken yanıt fixture'larıyla generation kontrolünü doğrula.

## WP-03 — Git yürütme ve işlem altyapısı

**Bağımlılık:** WP-01, WP-02.  
**Gereksinimler:** FR-21, FR-25, FR-26; NFR-01, NFR-02, NFR-03, NFR-04, NFR-05, NFR-06, NFR-07.  
**Amaç:** İşlemleri açık hedef, önkoşul ve doğrulanabilir sonuçla çalıştırmak.  
**Çıktı:** Executor, kuyruk, mesaj doğrulama, kimlik bağlantısı ve kalıcı journal.  
**Kapı:** Gerçek Git süreçlerinde yanlış hedef, lock, kesinti ve sonucu belirsiz işlem doğru modellenmeli.

- [ ] `spawn`, ayrı argümanlar, `shell:false`, literal pathspec ve kayıpsız NUL ayrıştırmasını uygula.
- [ ] Bounded output, timeout, hedefli süreç iptali ve işlem sonrası doğrulamayı kur.
- [ ] `commonDir` mutasyon kuyruğunu ve bağımsız repo paralelliğini doğrula; dış Git süreçlerinin sınırını test et.
- [ ] Trust gate'i host girişinde uygula; Webview mesajlarını şemayla doğrula ve CSP'yi etkinleştir.
- [ ] Kimlik akışında sırları argv/log/Webview dışında tut; hook ve imzalamayı sessizce atlama.
- [ ] Repo terminalini açık hedefle aç; yönetilmeyen komutları ayır ve sonrasında durumu yenile.
- [ ] Çökme/yeniden açılışta journal'ı gerçek Git durumuyla uzlaştır; mutasyonu otomatik tekrarlama.

## WP-04 — Changes ve commit

**Bağımlılık:** WP-03.  
**Gereksinimler:** FR-04, FR-05, FR-06, FR-27; NFR-08.  
**Amaç:** Kullanıcının seçtiği değişikliği doğru index ve commit içeriğine dönüştürmek.  
**Çıktı:** Dosya/hunk staging, diff, repo bazlı taslak, commit ve amend akışları.  
**Kapı:** Eklenti seçilmeyen içeriği stage etmemeli; eski hunk planı uygulanmamalı; hook kaynaklı kapsam sapması doğrulanıp gösterilmeli.

- [ ] Dosya/hunk stage ve unstage işlemlerini gerçek index üzerinden doğrula.
- [ ] Rename, binary, symlink, silme, satır sonu ve staged+unstaged birleşimlerini kapsa.
- [ ] Commit/amend hedefini, yazar ve mesaj taslağını worktree kimliğine bağla.
- [ ] Hook reddi ve imza iptalinde commit oluşup oluşmadığını kontrol et; hook index/mesajı değiştirirse gerçek commit'i göster ve push'u inceleme için durdur.
- [ ] Commit ve Push adımlarını ayrı sonuçlandır; klavye, tema ve iki dil metinlerini akışa ekle.

## WP-05 — Geçmiş ve grafik

**Bağımlılık:** WP-02, WP-03.  
**Gereksinimler:** FR-05, FR-10, FR-11, FR-27; NFR-02, NFR-08.  
**Amaç:** Gerçek commit ilişkilerini ölçeklenebilir ve erişilebilir biçimde sunmak.  
**Çıktı:** Sayfalı DAG, filtreler, arama, dosya geçmişi ve karşılaştırma.  
**Kapı:** Merge parent'ları, karşılaştırma yönü ve geçmiş sınırları doğru; tanımlı performans bütçeleri karşılanmış olmalı.

- [ ] OID/parent ilişkilerini gerçek fixture geçmişiyle karşılaştır.
- [ ] Filtrelenen veya henüz yüklenmemiş bağları ve shallow/partial sınırlarını açık göster.
- [ ] Commit/branch karşılaştırmasında parent, merge-base ve karşılaştırma yönünü doğrula.
- [ ] Sayfalama, iptal, cache ve görünür alan render'ını büyük fixture üzerinde ölç.
- [ ] Graph'a eşdeğer erişilebilir commit listesi, klavye ve tema davranışını tamamla.

## WP-06 — Branch, remote ve toplu işlemler

**Bağımlılık:** WP-03, WP-04.  
**Gereksinimler:** FR-01 (clone/init), FR-07, FR-08, FR-09, FR-12, FR-13, FR-14.  
**Amaç:** Yerel/uzak ref etkilerini açık hedeflerle yönetmek.  
**Çıktı:** Clone/init, branch/tag/remote/upstream yönetimi ve repo bazlı fetch/push batch planları.  
**Kapı:** Kaynak/hedef ref açık olmalı; kısmi başarı ve push belirsizliği kaybolmamalı.

- [ ] Branch geçişi/silme için kirli worktree ve başka worktree kullanımı kontrollerini uygula.
- [ ] Clone/init hedef klasörünü, mevcut içeriği ve nested repo ihtimalini doğrula; mevcut dosyaları örtülü ezme.
- [ ] Fetch ve push adreslerini ayır; upstream, tag ve prune etkilerini göster.
- [ ] Pull stratejisini açık seç; hata sonrasında otomatik farklı strateji deneme.
- [ ] Push'ta kaynak OID/ref, remote endpoint ve hedef ref'i önizlemede sabitle; birden fazla push adresi için alt sonuçları koru.
- [ ] Toplu fetch/push'ta her repo sonucunu ayrı kaydet; yalnız gerekli hedef için yeni deneme planla.
- [ ] Bağlantı kopması ve non-fast-forward/lease uyuşmazlığını gerçek remote fixture'larında sınayarak doğrula.

## WP-07 — Günlük gelişmiş Git akışları

**Bağımlılık:** WP-03, WP-04, WP-06.  
**Gereksinimler:** FR-15, FR-17, FR-18.  
**Amaç:** Merge/conflict, cherry-pick, revert ve stash işlerini tamamlanabilir akışlara dönüştürmek.  
**Çıktı:** Önizleme, conflict görünümü, continue/abort ve yeniden keşif davranışı.  
**Kapı:** Eylemler gerçek Git operasyon durumuna uymalı ve kullanıcı değişiklikleri korunmalı.

- [ ] Merge ve conflict çözümünde sonuç dosyalarıyla index durumunu birlikte doğrula.
- [ ] Cherry-pick/revert sırası ve merge parent seçimini plan önkoşuluna bağla.
- [ ] Stash create/apply/pop/drop için index/untracked kapsamını ve conflict sonucunu göster.
- [ ] Continue/abort önkoşullarını ve Extension Host yeniden açılışını gerçek fixture ile doğrula.
- [ ] Çatışma veya başarısız alt adımı tek bir başarı göstergesinin arkasında gizleme.

## WP-08 — Guided ve interactive rebase

**Bağımlılık:** WP-05, WP-07.  
**Gereksinimler:** FR-16.  
**Amaç:** Geçmiş yeniden yazımını incelenebilir plan ve duraklama noktalarıyla yönetmek.  
**Çıktı:** Plan editörü, reorder/reword/squash/fixup/drop ve uygulama önizlemesi.  
**Kapı:** Commit sırası ve plan geçerli olmalı; conflict/edit durakları ve destek sınırları doğrulanmalı.

- [ ] Kaynak/base OID'leriyle planı sabitle ve tarihçeye etkisini göster.
- [ ] Reorder/reword/squash/fixup/drop kombinasyonlarını geçerli/geçersiz fixture'larla sınayarak doğrula.
- [ ] Conflict ve edit duraklarında continue/abort akışını gerçek Git durumuna bağla.
- [ ] Kesinti ve yeniden açılışta mevcut rebase'i yeniden keşfet; otomatik temizleme yapma.
- [ ] Yayımlanmış tarihçeye etkiyi ve kapsam dışında kalan rebase seçeneklerini açık belgeye bağla.

## WP-09 — Worktree, submodule ve LFS

**Bağımlılık:** WP-02, WP-03, WP-06.  
**Gereksinimler:** FR-19, FR-20.  
**Amaç:** Ortak repo kaynaklarını ve alt repo/harici nesne ilişkilerini doğru yönetmek.  
**Çıktı:** Worktree yönetimi, temel submodule işlemleri, LFS durum ve hata akışları.  
**Kapı:** Ortak ref etkileri ve gitlink ayrımı doğru; eksik araç veya içerik anlaşılır olmalı.

- [ ] Worktree oluşturma/açma/kaldırma ve branch kullanımını kontrol et; kirli içerik kaybını engelle.
- [ ] Aynı commonDir altındaki ref/index rekabetini gerçek linked worktree'lerle doğrula.
- [ ] Kirli ve başlatılmamış submodule ile detached HEAD/gitlink davranışını göster.
- [ ] Eksik Git LFS, pointer/gerçek içerik ve indirme/kimlik hatalarını ayrı test et.
- [ ] LFS hook veya filtre hatasını başarılı normal Git işlemi gibi sunma.

## WP-10 — Teşhis ve kurtarma

**Bağımlılık:** WP-03; WP-04–09 ile birlikte ilerler.  
**Gereksinimler:** FR-22, FR-23, FR-24; NFR-03, NFR-04, NFR-05.  
**Amaç:** Hata kanıtından açıklanabilir ve kapsamı bilinen düzeltmeye ilerlemek.  
**Çıktı:** Tanı kuralları, kanıt modeli, rapor önizlemesi ve kontrollü kurtarma planları.  
**Kapı:** Kanıt/hipotez ayrılmalı; doğrulanmamış geri alma veya onarım garantisi verilmemeli.

- [ ] Auth, lock, upstream, hook/imza, obje/ref, ağ ve LFS hatalarını örneklerle sınıflandır.
- [ ] CLI ile arayüz karşılaştırmasında aynı komut/host/hedef koşullarını kaydet.
- [ ] Reset/discard/clean ve kurtarma öncesi kapsamı, korunacak içeriği ve önkoşulları göster; koruma başarısızsa değiştirici adımı başlatma.
- [ ] Reflog ve diğer kurtarma kaynaklarının kapsamadığı içeriği açık belirt.
- [ ] Korunan tracked/untracked içeriği gerçek dosyalar üzerinde geri yükle; yedek oluşturma hatasında veri değişmediğini test et.
- [ ] Rapor dışa aktarımından önce redaksiyon ve kullanıcı önizlemesini uygula; otomatik yükleme yapma.
- [ ] Belirsiz ağ sonucu ve iptal sonrasında gerçek durumu doğrula; onarımı otomatik tekrarlama.

## WP-11 — Bütünleşik kalite

**Bağımlılık:** WP-04–10.  
**Gereksinimler:** FR-01–FR-27 ve NFR-01–NFR-08.  
**Amaç:** Tam 1.0 kapsamını ürün, platform ve veri güvenliği açısından birlikte doğrulamak.  
**Çıktı:** Gereksinim başına test kanıtı, performans ölçümleri ve erişilebilirlik sonuçları.  
**Kapı:** Zorunlu testler geçmeli; açık P0 veya P1 engeli bulunmamalı.

- [ ] Matristen her gereksinimi anlamlı test/inceleme kanıtına bağla; eksik satır bırakma.
- [ ] Gerçek geçici repolar/bare remotes ile fonksiyonel matrisi ve Extension Host testlerini çalıştır.
- [ ] Yanlış repo, eski snapshot, dış Git süreci, crash ve belirsiz push regresyonlarını doğrula.
- [ ] Trust/message validation/redaksiyon, gerçek restore ve koruma başarısızlığı senaryolarını doğrula.
- [ ] WP-01 destek matrisinde minimum ve güncel sürümleri test et; uygulanamayan durumu gerekçelendir.
- [ ] Bölüm 24 bütçelerini tanımlı makine/cache/fixture koşullarıyla ölç ve kaydet.
- [ ] Açık/koyu/yüksek kontrast, klavye, ekran okuyucu ve dar panel akışlarını Türkçe ve İngilizce için doğrula.
- [ ] P0/P1 kayıtlarını kapat; diğer açık sınırlamaları görünür bırak.

## WP-12 — Kararlı paket ve yayın hazırlığı

**Bağımlılık:** WP-11.  
**Gereksinimler:** Tüm FR/NFR kabul kanıtları; özellikle NFR-04, NFR-06, NFR-07.  
**Amaç:** Doğrulanmış uygulamayı aynı artifact ve doğru yayın bilgileriyle dağıtıma hazırlamak.  
**Çıktı:** VSIX, kullanıcı belgeleri, değişiklik günlüğü ve somut yayın planı.  
**Kapı:** Bölüm 27'nin bütün kararlı sürüm kapıları sağlanmalı; test edilen paket ile dağıtılacak paket aynı olmalı.

- [ ] Publisher, lisans, extension kimliği, minimum sürümler ve destek iddialarını kesinleştir.
- [ ] Kilitlenmiş bağımlılıklardan paket üret; VSIX içeriğinde fixture, sır veya kullanıcı raporu bulunmadığını incele.
- [ ] SVG amblem varyantlarını ve PNG Marketplace ikonunu doğru yüzeylerde kullan.
- [ ] Temiz profil kurulumu, yeniden açılış, kaldırma, yükseltme ve ayar/journal migrasyonunu doğrula.
- [ ] Kurulum, kullanım, sorun giderme, gizlilik, bilinen sınırlamalar ve sürüm notlarını tamamla.
- [ ] Kaynak commit, araç sürümleri, VSIX özeti ve test kanıtlarını aynı yayın kaydına bağla.
- [ ] Yetkili yayın akışını güncel sağlayıcı kurallarıyla hazırla; gerçek yayın adımını somut paket yetkisiyle çalıştır.

## Kapanış kaydı

Her WP için aşağıdaki alanlar doldurulur; tamamlanma yüzdesi yalnız kutu sayısından türetilmez.

| Alan | Doldurulacak bilgi |
|---|---|
| İş paketi / sorumlu | WP kimliği ve atanan kişi |
| Kaynak / artifact | Commit, test edilen paket veya ilgili çıktı |
| Gereksinim kanıtı | Test raporu veya inceleme bağlantıları |
| Karar kaydı | İlgili ADR ve değişiklik gerekçesi |
| Açık durumlar | Engeller, sınırlamalar ve etkilediği gereksinimler |
| Kapı sonucu | Açık / kanıt inceleniyor / kapandı; tarih ve inceleyen |

Interactive rebase, worktree, temel submodule/LFS ve teşhis/kurtarma kapsamı bu listenin kararlı sürüm işidir. PR/issue/CI sağlayıcı panelleri, AI ve bulut ekip servisleri sonraki isteğe bağlı genişletmelerdir; bu kapıların yerine geçmez.
