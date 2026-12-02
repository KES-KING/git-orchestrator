# Git Orchestrator Uygulama Raporu

![Git Orchestrator amblemi](branding/git-orchestrator-orange.svg)

**Doküman sürümü:** 1.0  
**Hedef ürün sürümü:** 1.0.0 kararlı sürüm  
**Tarih:** 3 Aralık 2026  
**Belge türü:** Ürün gereksinimleri, teknik tasarım ve uygulama şartnamesi  
**Hedef platform:** VS Code masaüstü ve desteklenen uzak çalışma ortamları  
**Durum:** Geliştirmeye esas plan; uygulanmış veya testleri tamamlanmış ürün beyanı değildir.

Git Orchestrator, birden fazla Git deposunun değişikliklerini, geçmişini, branch yapısını ve operasyonlarını VS Code içinde ortak bir çalışma alanında yönetir. Ürünün ayırt edici odağı, kullanıcının doğru depoda çalışmasını sağlayan açık bağlam, görünür işlem yürütme ve kanıta dayalı hata teşhisidir. Bu rapor, ürünün yalnız başlangıç prototipini değil, tanımlı bütün çekirdek modülleriyle ilk kararlı sürüme ulaşmasını kapsar.

## İçindekiler

- [1. Kapsam ve alınan kararlar](#bolum-1)
- [2. Ürün amacı ve konumlandırma](#bolum-2)
- [3. Marka ve amblem kullanımı](#bolum-3)
- [4. Arayüz ve bilgi mimarisi](#bolum-4)
- [5. Kararlı sürüm gereksinimleri](#bolum-5)
- [6. Uçtan uca kullanım senaryoları](#bolum-6)
- [7. Platform ve teknoloji kararları](#bolum-7)
- [8. Modül sınırları](#bolum-8)
- [9. Veri modeli ve mesaj sözleşmeleri](#bolum-9)
- [10. Git süreç yürütme](#bolum-10)
- [11. İşlem kuyruğu ve eşzamanlılık](#bolum-11)
- [12. Repo keşfi, durum ve önbellek](#bolum-12)
- [13. Remote geliştirme ve kimlik doğrulama](#bolum-13)
- [14. Ayarlar, kayıt ve gizlilik](#bolum-14)
- [15. Değişiklik hazırlama ve commit](#bolum-15)
- [16. Geçmiş grafiği ve karşılaştırma](#bolum-16)
- [17. Branch, remote ve tag](#bolum-17)
- [18. Merge ve conflict çözümü](#bolum-18)
- [19. Rebase, cherry-pick, revert ve stash](#bolum-19)
- [20. Worktree, submodule ve LFS](#bolum-20)
- [21. Teşhis motoru](#bolum-21)
- [22. Kurtarma ve işlem sonuçlarının doğrulanması](#bolum-22)
- [23. Test stratejisi ve test matrisi](#bolum-23)
- [24. Performans ve erişilebilirlik](#bolum-24)
- [25. İş paketleri ve tam geliştirme yol haritası](#bolum-25)
- [26. Paketleme ve dağıtım](#bolum-26)
- [27. Kararlı sürüm kabul ölçütleri](#bolum-27)
- [28. Riskler ve karar kaydı](#bolum-28)
- [29. Bakım ve sonraki geliştirmeler](#bolum-29)
- [30. Teknik referanslar ve paket rehberi](#bolum-30)

<a id="bolum-1"></a>

## 1. Kapsam ve alınan kararlar

### 1.1. Görüşmelerde kesinleşen ürün yönü

Projenin adı **Git Orchestrator** olarak belirlenmiştir. Ürün, VS Code içinde gelişmiş Git yönetimi sağlayan bir eklenti olacaktır. Birden fazla repo yönetimi, commit hazırlama ve gönderme, geçmiş ve branch görselleştirmesi, gelişmiş Git operasyonları ve kuvvetli hata teşhisi çekirdek gereksinimlerdir. Tasarım teknik ve kurumsal karakter taşımalıdır.

Amblem için node ve edge geometrisi, yıldızı andıran yerleşim ve Git görsel dilini çağrıştıran düğüm/bağlantı yapısı seçilmiştir. Görüşmede üretilen turuncu, siyah ve beyaz SVG dosyaları bu pakete özgün içerikleri korunarak eklenmiştir. Önceki raster deneme, seçilen SVG kimliğinin yerine kullanılmaz.

Geliştirme aşamaları mühendislik bağımlılıklarını ve doğrulama sırasını belirler. Ara kilometre taşları, kararlı sürüm kapsamını küçültmek veya ileri Git işlemlerini belirsiz bir tarihe bırakmak anlamına gelmez. Bölüm 5'teki zorunlu işlevler, kararlı sürümün kabul kapsamıdır.

### 1.2. Tasarım kararları ile dış bağımlılıkların ayrımı

Bu rapor TypeScript extension host, React webview, sistem Git executable'ı, repo durum deposu ve merkezi işlem kuyruğunu uygulama başlangıç kararları olarak önerir. Bunlar teknik doğrulama aşamasında çalıştırılabilir prototiple kontrol edilecek, değişmeleri gerekirse karar kaydında gerekçesiyle güncellenecektir.

Marketplace publisher kimliği, kaynak repo sahibi, lisans ve kesin minimum destek sürümleri kullanıcı adına atanmış değildir. Bunlar tanımlı iş paketlerinde ve yayın öncesi kontrol noktasında kesinleşir. Bu kararların açık olması, çekirdek mimarinin ve işlevlerin geliştirilmesini engellemez.

### 1.3. Belgenin kullanımı

Ürün ve tasarım ekibi 1-6. bölümleri; uygulama geliştiricileri 7-22. bölümleri; test ve yayın sorumluları 23-29. bölümleri birlikte esas almalıdır. Teknik sözleşmeler, kullanıcıya gösterilen davranışla çelişmemelidir. Örneğin arayüzde "yalnız bu dosya stage edilecek" deniyorsa yürütme katmanının tüm repoya `git add` uygulaması kabul edilemez.

Kod örnekleri sözleşme ve tasarım örnekleridir. Bunları tamamlanmış uygulama dosyası olarak değerlendirmemek gerekir. İş paketleri uygulama kodunun, testlerin ve dağıtılabilir VSIX'in ayrıca üretilmesini tanımlar.

<a id="bolum-2"></a>

## 2. Ürün amacı ve konumlandırma

### 2.1. Çözülen problem

Birden fazla bileşeni ayrı repolarda geliştiren kullanıcı, repo bağlamını sürekli değiştirmek zorunda kalır. Hangi branch'te değişiklik bulunduğu, hangi commit'lerin gönderilmediği, bir senkronizasyonun hangi adımda kesildiği ve bir Git hatasının yerel mi uzak kaynaklı mı olduğu parçalı ekranlardan takip edilir. Git Orchestrator bu bilgileri aynı çalışma ortamında birleştirir.

Güncel VS Code zaten çoklu repo, commit grafiği ve geçmiş inceleme yetenekleri sağlar. Ürünün konumu bu yeteneklerin yokluğu üzerine kurulmaz; daha bütünlüklü çoklu repo akışı, açık komut yürütme ve teşhis deneyimi üzerine kurulur. Kaynak: [VS Code Source Control](https://code.visualstudio.com/docs/sourcecontrol/overview), [History](https://code.visualstudio.com/docs/sourcecontrol/history).

### 2.2. Ürün ilkeleri

1. **Hedef açık olmalıdır.** Repo, çalışma ortamı, branch ve varsa remote, işlemin yanında görünür.
2. **Niyet ile yürütme ilişkilendirilmelidir.** Kullanıcının seçtiği eylem, planlanan adımlar ve gerçekten çalışan komutlar tek operasyon kaydında izlenir.
3. **Sonuç gerçeği yansıtmalıdır.** Kısmi başarı, conflict, iptal ve sonucu belirsiz ağ işlemleri ayrı durumlardır.
4. **Kullanıcının mevcut düzeni korunmalıdır.** Var olan remotes, credential helper, imzalama, hooks ve Git yapılandırması görünür kurallarla kullanılır.
5. **Çekirdek kullanım yerel çalışmalıdır.** Ürün hesabı ve harici analiz servisi olmadan repolar incelenebilir ve yerel Git işlemleri yapılabilir. Remote işlemler kendi ağ bağlantılarını gerektirir.
6. **Görsel durum açıklanabilir olmalıdır.** Renk tek başına anlam taşımaz; metin, ikon ve ayrıntı görünümüyle desteklenir.

### 2.3. Kullanıcı profilleri ve iş bağlamı

| Kullanıcı | Temel ihtiyacı | Ürün karşılığı |
| --- | --- | --- |
| Birden fazla repo kullanan geliştirici | Değişiklikleri ve gönderim durumunu birlikte görmek | Repo grupları, filtreler ve ortak durum ekranı |
| Teknik lider | Branch ilişkilerini, işlem etkisini ve hatayı incelemek | Graph, karşılaştırma, operasyon kaydı ve teşhis |
| Terminal deneyimi olan geliştirici | Komut üzerinde kontrolünü korumak | Açık parametreler, komut önizlemesi ve repo terminali |
| Uzak ortamda çalışan geliştirici | Doğru host ve doğru Git ile çalışmak | Host bilgisi, remote uyumlu executor ve kimlik doğrulama teşhisi |

Çok bileşenli bir proje için kontrol düzlemi, web, kurulum ve güncelleme repoları tek kullanıcı grubunda toplanabilir. Bu örnek bir kullanım senaryosudur; mevcut repoların canlı durumuna ilişkin bir tespit değildir.

<a id="bolum-3"></a>

## 3. Marka ve amblem kullanımı

### 3.1. İsim ve teknik kimlik

Görünen ürün adı **Git Orchestrator** olarak yazılır. Paket ve komut adları için `git-orchestrator` ve `gitOrchestrator` biçimleri önerilir. Bunlar yayıncı kimliği atanmış veya Marketplace'te rezerve edilmiş adlar değildir. Açıklayıcı ürün ifadesi "VS Code için çoklu repo yönetimi, gelişmiş Git işlemleri ve hata teşhisi" olarak kullanılabilir.

Uygulamanın iç modülleri Orchestrator Core, Engine, Workspace, Graph, Inspector, Diagnostics, Recovery ve Scheduler sorumlulukları etrafında ayrılır. Kullanıcı arayüzünde ise mümkün olduğunca görev adları kullanılır: Depolar, Değişiklikler, Geçmiş, Branch'ler ve İşlemler.

### 3.2. Amblem geometrisi

| Özellik | Özgün SVG dosyalarındaki değer |
| --- | --- |
| Vektör alanı | `viewBox="0 0 256 256"` |
| Ana düğümler | 1 merkez ve 5 çevre düğümü |
| Bağlantılar | Merkezden çevreye uzanan 5 edge |
| Çizgi kalınlığı | 17 SVG birimi, yuvarlatılmış uçlar |
| Çevre düğümü | Dış yarıçap 20; iç boşluk yarıçapı 8 |
| Merkez düğümü | Dış yarıçap 26; iç boşluk yarıçapı 11 |
| Turuncu | `#F05032` |
| Siyah | `#161616` |
| Beyaz | `#FFFFFF` |
| Arka plan | Şeffaf; düğüm içleri maskeyle gerçekten boşaltılmış |

Merkez düğüm koordinasyon çekirdeğini, dış düğümler repo ve geliştirme hatlarını, bağlantılar işlemler arasındaki koordinasyonu simgeler. Yıldız biçimi bir marka sembolüdür; gerçek Git geçmişinin topolojik gösterimi olarak kullanılmaz.

![Amblem renk varyantları](branding/logo-onizleme.png)

### 3.3. Kullanım kuralları

Ana marka alanında turuncu, açık arka planda siyah, koyu arka planda beyaz varyant kullanılır. Amblem orantılı ölçeklenir; edge açısı veya düğüm sayısı yüzeye göre rastgele değiştirilmez. Çevresinde en az bir dış düğüm yarıçapı kadar boşluk bırakılması tasarım kuralıdır. Beyaz amblem açık zemin üzerinde gösterilmez.

VS Code Activity Bar kullanımı için 16, 20, 24 ve 32 piksel ölçekte görsel kontrol gerekir. Paket, mevcut SVG'lerin küçük boyut önizlemesini içerir; gerçek VS Code teması ve ekran ölçeklendirmesi üzerindeki kabul testi yayın iş paketinin parçasıdır. Ana eklenti simgesinin `package.json` alanında SVG kullanılamadığı için turuncu amblemin 256 ve 1024 piksel PNG çıktıları da pakete eklenir. Kaynak: [Publishing Extensions](https://code.visualstudio.com/api/working-with-extensions/publishing-extension), [Extension Manifest](https://code.visualstudio.com/api/references/extension-manifest).

Bu rapor ürüne bir tescil, Git projesiyle resmi ortaklık veya hazır lisans atamaz. Yayın sırasında ürün sahibi ve lisans bilgileri açıkça yazılacaktır.

<a id="bolum-4"></a>

## 4. Arayüz ve bilgi mimarisi

### 4.1. Yüzeyler

Eklenti Activity Bar'da kendi girişini, kenar çubuğunda doğal VS Code Tree View repo listesini, editör alanında geniş bir yönetim webview'ını sunar. Command Palette ve bağlam menüleri temel eylemleri ana ekran açılmadan da kullanılabilir kılar. Diff için VS Code'un belgelenmiş editör yüzeyi kullanılır. Kaynak: [Tree View API](https://code.visualstudio.com/api/extension-guides/tree-view), [Webview API](https://code.visualstudio.com/api/extension-guides/webview), [Built-in Commands](https://code.visualstudio.com/api/references/commands).

| Ekran | Ana içerik | Sürekli görünen bağlam |
| --- | --- | --- |
| Depolar | Gruplar, branch, dosya sayıları, upstream, işlem sonucu | Host, repo yolu, son yenileme |
| Değişiklikler | Staged, unstaged, untracked ve conflicted alanları; commit taslağı | Repo, branch, yazar, devam eden Git işlemi |
| Geçmiş | Commit grafiği, filtreler, ref etiketleri ve commit ayrıntıları | Repo, kapsam filtresi, HEAD ve güncellik |
| Branch'ler | Local/remote branch, tag, worktree ve upstream ilişkileri | Seçili ref, remote ve aktif worktree |
| İşlemler | Kuyruk, adımlar, maskelenmiş çıktı, teşhis ve sonraki eylem | Operasyon hedefi, zaman ve durum |

### 4.2. Depolar ekranı

Her satır repo adı, kısa yol, host, branch, staged/unstaged/untracked sayıları, conflict sayısı, upstream ve son işlem sonucunu gösterir. Sabitleme ve gruplama kullanıcıya aittir; Git verisini değiştirmez. Filtreler "değişiklik var", "gönderim bekliyor", "hata var" ve "işlem sürüyor" gibi görev odaklıdır.

Ahead/behind göstergesi veri kaynağının zamanını taşır. Fetch olmadan uzak sunucunun canlı durumunu bildiği izlenimi vermez. Upstream yokken sıfır sayısı gösterilmez; "upstream tanımlı değil" gösterilir. Kaynak: [Repositories and remotes](https://code.visualstudio.com/docs/sourcecontrol/repos-remotes).

### 4.3. Değişiklikler ekranı

Commit taslağı repo/worktree kimliğine bağlıdır. Kullanıcı başka repoya geçtiğinde taslak veya açık gönderim planı yeni hedefe taşınmaz. Dosya seçimi ile stage seçimi ayrılır; diff açmak dosyayı değiştirmez. Kısmi staging uygulanırken dosyanın iki durum listesinde birden bulunabileceği açıklanır.

Commit düğmesi yerel kayıt, Push düğmesi seçili hedefe gönderim anlamındadır. Commit ve Push birleşik eylemi iki adımı ayrı sonuçlarıyla gösterir. "Senkronize et" eylemi sunulursa uygulanacak fetch/integration/push adımları görünür olmalıdır; pull stratejisi belirsiz bırakılmaz.

### 4.4. Geçmiş ve ayrıntı alanı

Grafik satırı kısa OID, commit özeti, yazar, zaman ve ref etiketleri taşır. Sağ panel commit açıklaması, parent'lar, değişen dosyalar ve uygun işlemleri gösterir. Tarih/yazar/yol filtreleri grafikte görünmeyen ilişkileri açıkça belirtir. Bir commit'in yalnız tek branch'e ait olduğu varsayılmaz.

Çoklu repo aktivite zaman çizelgesi ile tek repo commit grafiği farklı görünümlerdir. Birbirinden bağımsız object veritabanlarını bağlı tek bir geçmiş gibi çizmeyiz. Merge commit karşılaştırmasında hangi parent'ın esas alındığı görünürdür.

### 4.5. İşlem ve conflict deneyimi

İşlem paneli önizleme, yürütme ve sonuç alanlarından oluşur. Her adımın başlangıcı, süresi, hedefi ve sonucu kayda bağlıdır. Kullanıcı girdisi bekleyen kimlik doğrulama ile donmuş süreç aynı göstergeyi paylaşmaz. Conflict oluştuğunda ilgili dosyalar, yürütülen Git işlemi ve kullanılabilir continue/abort eylemleri birlikte gösterilir.

Eklenti kapatılıp açıldığında sadece eski günlükteki "running" değeri kullanılmaz. Git'in gerçek durumundan aktif operasyon yeniden keşfedilir. Sonuç doğrulanamıyorsa açıklayıcı bir durum gösterilir; otomatik başarı veya otomatik yeniden deneme yapılmaz.

### 4.6. Görsel ve erişim davranışları

Tema renkleri VS Code değişkenlerinden alınır. Turuncu marka rengi seçimi, hata/başarı semantiğinin yerini almaz. Temel işler klavyeyle tamamlanabilir; odak, panel açılıp kapanırken belirlenmiş bir yere döner. Uzun repo adları kısaltılabilir ancak tam yol erişilebilir ayrıntıda bulunur. Boş, yükleniyor, hata, desteklenmiyor ve bağlantı kesildi durumları her ekran için tasarlanır. İlk kararlı sürüm Türkçe ve İngilizce metin kaynaklarını kapsar; metinler bileşen içine gömülmez.

<a id="bolum-5"></a>

## 5. Kararlı sürüm gereksinimleri

### 5.1. İşlevsel kapsam

Aşağıdaki gereksinimler kararlı 1.0 sürümünün çekirdek kapsamıdır. Teknik bağımlılık nedeniyle farklı aşamalarda geliştirilirler; tamamlanmaları yayın kabulünde izlenir.

| Kimlik | Gereksinim | Tamamlanma ölçütü |
| --- | --- | --- |
| FR-01 | Clone/init ve workspace/manuel konumdan repo keşfi | Hedef klasör içeriği doğrulanır; nested repo ve worktree ayrılır |
| FR-02 | Repo grupları, sabitleme, filtre ve arama | Düzen yeniden açılışta korunur; Git verisi değişmez |
| FR-03 | Güncel çalışma durumu | Dosya durumları ve veri yaşı ayrı gösterilir |
| FR-04 | Dosya ve hunk düzeyinde stage/unstage | Seçilmeyen içerik index'e girmez |
| FR-05 | Diff ve dosya geçmişi | Doğru iki sürüm karşılaştırılır; binary durum açıklanır |
| FR-06 | Commit, amend, yazar ve mesaj taslağı | Hooks ve imzalama sonucu görünür; hedef bağlam korunur |
| FR-07 | Fetch ve seçilmiş pull stratejisi | Gerçek işlem adımları ve conflict durumu izlenir |
| FR-08 | Açık kaynak/hedef ref ile push | Gönderilecek commit'ler ve remote görünür |
| FR-09 | Çoklu repo fetch/push iş grupları | Repo bazında kısmi başarı ve yeniden deneme raporu |
| FR-10 | Commit grafiği ve filtreleme | Parent ilişkileri, sayfalama ve kesilmiş bağlar doğru |
| FR-11 | Commit/branch karşılaştırması | Karşılaştırma kapsamı ve merge-base seçimi açık |
| FR-12 | Branch oluşturma, geçiş, ad değiştirme, silme | Kirli worktree ve başka worktree kullanımı kontrol edilir |
| FR-13 | Remote ve upstream yönetimi | Fetch/push adresi ve branch eşleşmesi doğrulanır |
| FR-14 | Tag inceleme ve yönetimi | Yerel/uzak etki ayrılır, gönderim hedefi açık |
| FR-15 | Merge ve conflict çalışma akışı | Dosyalar çözülür, continue/abort koşulları doğru |
| FR-16 | Rebase ve interactive rebase | Planlanan commit sırası ve kesinti sonrası durum izlenir |
| FR-17 | Cherry-pick ve revert | Parent ve sıralama önkoşulları doğrulanır |
| FR-18 | Stash inceleme, oluşturma, apply/pop/drop | Index, untracked kapsamı ve conflict etkisi açıklanır |
| FR-19 | Worktree oluşturma, açma ve yönetimi | Ortak repo ilişkisi ve kirli içerik korunur |
| FR-20 | Submodule ve LFS durumunu ele alma | Gitlink, detached durum ve eksik LFS aracı açıklanır |
| FR-21 | Operasyon kuyruğu ve kalıcı işlem günlüğü | Tüm yönetilen mutasyonlar hedef ve sonuçla izlenir |
| FR-22 | Teşhis kuralları ve kullanıcıya açıklama | Kanıt, hipotez ve uygulanacak düzeltme ayrılır |
| FR-23 | Reflog, reset/discard/clean ve bağlama uygun kurtarma | Koruma kapsamı doğrulanır; yedek başarısızsa değiştirici adım başlamaz |
| FR-24 | Maskelenmiş teşhis raporu dışa aktarma | Kullanıcı raporu önizleyebilir; hassas veri taşınmaz |
| FR-25 | Repo bağlamında terminal ve komut erişimi | Terminal hedefi açık; yönetilmeyen işlemler ayrıştırılır |
| FR-26 | Uzak çalışma ortamları | Git doğru hostta çalışır; bağlantı kaybı doğru ele alınır |
| FR-27 | Tema, klavye ve yerelleştirme | Temel akışlar desteklenen temalarda ve iki dilde anlaşılır |

### 5.2. İşlevsel olmayan gereksinimler

| Kimlik | Gereksinim | Uygulama yaklaşımı |
| --- | --- | --- |
| NFR-01 | Doğru hedef ve tutarlı durum | Kimlikli istek, generation token, yürütme öncesi durum kontrolü |
| NFR-02 | Sınırlı kaynak tüketimi | Sayfalama, görünür alan çizimi, bounded output ve cache |
| NFR-03 | İzlenebilirlik | Operasyon kimliği, adımlar, sonuç ve teşhis bağlantısı |
| NFR-04 | Yerel veri kontrolü | Çekirdekte hesap zorunluluğu yok; otomatik log yükleme yok |
| NFR-05 | Süreç ve webview güvenliği | Trust gate, parametre doğrulama, CSP, maskelenmiş kayıt |
| NFR-06 | Platform uyumluluğu | Host adapter, capability probe ve gerçek ortam testleri |
| NFR-07 | Bakım yapılabilirliği | Modül sınırları, typed contracts, gerçek Git fixture'ları |
| NFR-08 | Erişilebilirlik | Odak yönetimi, metinli durum, klavye ve ekran okuyucu testleri |

### 5.3. Kararlı çekirdeğin sınırı

GitHub/GitLab sağlayıcı API'leri üzerinden PR inceleme, issue yönetimi, CI paneli, yapay zekâ ile commit yazma, ekip hesabı ve bulut senkronizasyonu sonraki genişletmelerdir. Normal Git remote işlemleri bu servis modüllerine bağımlı değildir. Repo içeriğini harici bir modele göndermek çekirdek davranış olarak tanımlanmaz.

<a id="bolum-6"></a>

## 6. Uçtan uca kullanım senaryoları

### 6.1. Birden fazla repoda günlük çalışma

Kullanıcı workspace'i açar; keşfedilen repolar ilgili grupta listelenir. "Değişiklik var" filtresinden bir repo seçer, değişiklikleri inceler, dosya veya hunk'ları stage eder. Commit taslağını yazar ve yerel commit oluşturur. Gönderim planında kaynak branch, hedef remote/ref ve bekleyen commit'leri görür; push sonucunu işlem panelinden takip eder. Ardından diğer repoya geçer. Her repodaki taslak ve seçili görünüm kendi kimliğiyle saklanır.

Kabul koşulu, tüm işlemlerin doğru repo üzerinde yapılması ve bir repoda yaşanan ağ hatasının diğer repoların yerel incelemesini bloke etmemesidir. Repo seçiminin değişmesi, sıradaki operasyonun hedefini değiştiremez.

### 6.2. Geçmişten sorunlu değişikliği bulma

Kullanıcı geçmiş ekranında dosya yolu ve tarih filtresi uygular. Bir commit'i seçip parent ilişkisini ve diff'i inceler. İkinci bir commit ile karşılaştırma yapar. Değişikliği geri almak istediğinde revert planı hazırlanır; ilgili HEAD ve worktree koşulları kontrol edilir. Conflict çıkarsa çözüm moduna geçilir; işlem başarıyla tamamlanana kadar tek yeşil sonuç gösterilmez.

### 6.3. Birleşik işlemde kısmi başarı

Commit ve Push seçildiğinde commit adımı başarılı, push adımı yetki nedeniyle başarısız olabilir. Ekran "commit oluşturuldu, gönderim tamamlanmadı" bilgisini ayrı sonuçlarla gösterir. Yeniden deneme yalnız push planını yeniden hazırlar; aynı içerikle ikinci commit oluşturmaya çalışmaz. Kullanıcı teşhis ekranında kimlik doğrulama ile yazma yetkisi farkını görür.

### 6.4. Branch geçmişini düzenleme

Kullanıcı seçili branch için interactive rebase açar. Başlangıç commit aralığı, kullanılacak taban ve etkilenen commit'ler görünürdür. Pick, reword, squash, fixup ve izin verilen sıralama değişiklikleri planlanır. Yürütme öncesi durum yeniden doğrulanır. Bir çatışmada işlem durur ve çözüm bekler; yeniden açılışta devam eden rebase tespit edilir. Kurtarma referansı sadece commit geçmişini korur, bütün çalışma dosyalarının yedeği olarak sunulmaz.

### 6.5. Terminal ile arayüzün farklı davrandığı hata

Önceki görüşmede terminalden `push` çalışırken arayüz günlüğünde `pull --tags` ve `bad object` hatası görülmesi bir teşhis örneğidir. Eklenti önce niyet ile gerçek komut zincirini karşılaştırır; ardından host, Git yolu, repo ve ilgili ref/object bulgularını sunar. Benzer hata metni görülmesi otomatik olarak aynı kök nedene işaret etmez. Örnek, mevcut repo üzerinde gerçekleştirilmiş bir inceleme olarak raporlanmaz.

### 6.6. Toplu gönderimde farklı sonuçlar

Kullanıcı dört repoyu seçerek her biri için push planını inceler. Üç repo tamamlanır, bir repo non-fast-forward nedeniyle durur. İş grubu bu dört sonucu korur. Kullanıcı başarısız repo için gelen geçmişi inceler, kendi çalışma politikasına göre birleştirir ve yeni hedef durumuyla yeniden gönderir. Diğer repoların başarılı işlemleri geri alınmaz ve baştan çalıştırılmaz.

<a id="bolum-7"></a>

## 7. Platform ve teknoloji kararları

Git Orchestrator 1.0, VS Code içinde çalışan, sistemdeki Git kurulumunu kullanan ve temel işlevleri için harici sunucu gerektirmeyen bir eklenti olarak geliştirilecektir. Çekirdek TypeScript ile yazılacak; dosya sistemi, süreç yönetimi ve Git işlemleri Node.js extension host içinde yürütülecektir. React yalnızca gelişmiş çalışma ekranını oluşturacak, Git çalıştırma yetkisi taşımayacaktır. Bu ayrım, arayüz yenilendiğinde devam eden bir işlemin kaybolmasını ve aynı operasyonun tekrar başlamasını önler.

| Katman | Karar | Uygulama gerekçesi |
|---|---|---|
| Eklenti çekirdeği | TypeScript, strict tip denetimi | Operasyon sözleşmeleri ve durum geçişlerini açık tutmak |
| Çalışma ortamı | VS Code Node.js workspace extension host | Git'i çalışma alanının bulunduğu ortamda çalıştırmak |
| Gelişmiş arayüz | React ve paketlenmiş yerel Webview kaynakları | Commit grafiği, karşılaştırma ve işlem ayrıntıları |
| Yerel arayüz | TreeView, Quick Pick, Command Palette | Repo gezgini ve hızlı klavye kullanımı |
| Dosya karşılaştırma | `vscode.diff` ve salt okunur revision sağlayıcısı | Editörün mevcut karşılaştırma deneyimini kullanmak |
| Git altyapısı | Bağımsız `GitExecutor` | Parametre, çıktı, iptal ve teşhis üzerinde kontrol |
| Yerleşik Git bağlantısı | Opsiyonel `vscode.git` adaptörü | Keşif ve durum olaylarıyla birlikte çalışmak |
| Paketleme | Extension host ve Webview için ayrı bundle | Node bağımlılıklarının tarayıcı paketine karışmasını önlemek |

Webview, bağımsız bir web uygulaması gibi sunucu başlatmayacaktır. React çıktıları VSIX içine alınacak; CDN, uzak script veya geliştirme sunucusu çalışma zamanı bağımlılığı olmayacaktır. Tema renkleri VS Code değişkenlerinden gelecek. Uzun commit listeleri sanallaştırılacak; graph hesaplaması ölçümlerde extension hostu bloke ederse ayrı worker'a taşınacaktır. Başlangıçta native modül zorunluluğu getirilmeyerek farklı işletim sistemlerinde dağıtım sade tutulacaktır. [Webview API](https://code.visualstudio.com/api/extension-guides/webview) ve [Tree View API](https://code.visualstudio.com/api/extension-guides/tree-view) bu yüzeyleri destekler.

Kararlı ürün yalnızca yayımlanmış public VS Code API'lerini kullanacaktır. Proposed API'ler üretim akışının zorunlu bağımlılığı olmayacak; değerlendirilecek deneyler ayrı geliştirme yapılandırmasında tutulacaktır. `vscode.git.getAPI(1)` Microsoft tarafından yayımlanan bir eklenti API'sidir; buna rağmen çekirdek `vscode` API'sinden ayrı bir adaptör arkasında sürüm ve kullanılabilirlik denetimiyle tüketilecektir. Kaynaklar: [Proposed API](https://code.visualstudio.com/api/advanced-topics/using-proposed-api), [Git extension API](https://github.com/microsoft/vscode/blob/main/extensions/git/README.md).

Minimum VS Code sürümü, desteklenen Git tabanı ve build sırasında kullanılacak Node araç sürümü teknik keşif aşamasında kesinleştirilecektir. Karar; gerekli public API'ler, Git özellikleri, işletim sistemi matrisi ve CI sonuçlarıyla kaydedilecektir. Kullanıcının ayrıca Node kurması gerekmeyecek; extension hostun sağladığı Node ortamına uygun derleme yapılacaktır. Manifest'teki `engines.vscode`, tip paketleri ve destek matrisi aynı kararı yansıtmalıdır. Bu rapor doğrulanmamış bir “en güncel sürüm” numarası varsaymaz.

<a id="bolum-8"></a>

## 8. Modül sınırları

![Git Orchestrator teknik mimarisi](docs/diyagramlar/mimari.png)

*Şekil 1. Arayüz, istek doğrulama, işlem kuyruğu ve Git yürütme sınırları. Düzenlenebilir SVG ve Mermaid kaynakları paket içinde bulunur.*

Mimari, UI bileşenlerinin doğrudan Git komutu üretmesini engelleyen bir uygulama katmanına dayanacaktır. Bir buton yalnızca tanımlı bir niyet bildirir; hedef repo, önkoşullar, çalışma bağlamı ve gerçek komut host tarafından çözümlenir. Aşağıdaki modüller ayrı sorumluluklar taşır:

| Modül | Sorumluluk | Sınır |
|---|---|---|
| `RepositoryRegistry` | Repo ve worktree kimlikleri, keşif ve yaşam döngüsü | Git işlemi başlatmaz |
| `StateService` | HEAD, index, dosyalar, refs ve operasyon durumu | UI seçimini gerçek Git durumu saymaz |
| `OperationPlanner` | İstekten uygulanabilir plan üretmek | Hazırlık sırasında değişiklik yapmaz |
| `OperationScheduler` | Kuyruk, öncelik, kaynak kilitleri | Dış süreçleri kontrol ettiğini varsaymaz |
| `GitExecutor` | Süreç başlatma, akış, zaman aşımı, sonlandırma | Ürün adına onarım kararı vermez |
| `GitParsers` | Belgelenmiş makine çıktısını çözümlemek | Görünüm metninden dosya yolu üretmez |
| `HistoryService` | Commit grafiği, sayfalama, karşılaştırma | Tüm geçmişi baştan belleğe yüklemez |
| `DiagnosticService` | Hata sınıflandırması ve kanıt toplama | Belirsiz tanıyı kesin neden gibi sunmaz |
| `RecoveryService` | Doğrulanmış kurtarma seçenekleri | Kullanıcı değişikliklerini örtülü silmez |
| `OperationJournal` | Süreç ve doğrulama sonuçlarını kaydetmek | Parola, token veya tam ortam dökümü saklamaz |
| `VscodeBridge` | Komutlar, TreeView, Webview, diff URI'leri | Çekirdeği VS Code dahili nesnelerine bağlamaz |

Alan modelleri `vscode.Uri`, React bileşeni veya child process nesnesi taşımaz. Bu nesneler adaptör sınırlarında çevrilir. Böylece planlama, durum makinesi ve parser testleri VS Code açılmadan çalışabilir; gerçek entegrasyon testleri ise aynı çekirdeği extension host içinde doğrular. Modüller ortak bir değişken nesneyi güncellemek yerine değişmez snapshot ve açık olaylar paylaşır.

`BuiltinGitAdapter`, API mevcutsa repo açılma/kapanma ve durum değişikliklerinden yararlanır. API devre dışıysa keşif ve GitExecutor çalışmayı sürdürür. Aynı commit'in hem adaptör hem bağımsız yürütücü tarafından başlatılması yasaktır. Yerleşik eklenti yalnızca ek bilgi kaynağıdır; operasyonun sahibi plan üzerinde belirtilir. Git sağlayıcısının tipleri ve enablement davranışı [resmî declaration dosyasında](https://github.com/microsoft/vscode/blob/main/extensions/git/src/api/git.d.ts) tanımlıdır.

Güven denetimi ortak host girişinde ve her değiştirici operasyon öncesinde uygulanır. Güvenilmeyen workspace için ilk kararlı sürümde Git süreçleri çalıştırılmaz; yalnızca açıklama ve eklentinin kendi ayarları gösterilir. Butonu gizlemek yeterli değildir: aynı komut Command Palette veya başka bir çağrı üzerinden gelince de reddedilir. Güven kararı VS Code'un mevcut mekanizmasına bırakılır; proje dosyası bu kararı değiştiremez. [Workspace Trust rehberi](https://code.visualstudio.com/api/extension-guides/workspace-trust) hem manifest bildirimini hem çalışma zamanı kontrolünü açıklar.

<a id="bolum-9"></a>

## 9. Veri modeli ve mesaj sözleşmeleri

Repo ile worktree farklı kimliklere sahip olacaktır. Aynı `commonDir` alanını paylaşan worktree'ler aynı nesne veritabanı ve ortak referans alanıyla ilişkilidir; çalışma dizinleri, index ve HEAD bağlamları ayrıdır. Repo kimliği host kimliği ve doğrulanmış ortak Git dizininden; worktree kimliği host kimliği ve worktree'ye özgü Git dizininden türetilir. Ekrandaki klasör adı benzersiz kimlik değildir. Git'in dizin bilgileri [rev-parse](https://git-scm.com/docs/git-rev-parse), worktree ilişkileri [worktree](https://git-scm.com/docs/git-worktree) üzerinden alınır.

```ts
type ObjectId = string; // Algoritmaya göre doğrulanır; 40 karakter varsayılmaz.

interface RepositoryIdentity {
  repositoryId: string;
  worktreeId: string | null; // Bare repository için null.
  hostId: string;
  rootUri: string;
  gitDir: string;
  commonDir: string;
  kind: "repository" | "worktree" | "submodule" | "bare";
}

interface RepositorySnapshot {
  snapshotId: string;
  repositoryId: string;
  worktreeId: string | null;
  generation: number;
  headOid: ObjectId | null;
  branchRef: string | null;
  operation: "none" | "merge" | "rebase" | "cherry-pick" | "revert" | "bisect";
  observedAt: number;
}
```

`headOid: null` boş bir repo için geçerli olabilir; `branchRef: null` detached HEAD anlamına gelebilir. Bu durumlar hata olarak tekleştirilmez. Bare repository'nin worktree kimliği yoktur; history/ref/fetch gibi uygun sorgu ve işlemler repository/gitDir bağlamında yürütülür. Stage, commit ve checkout gibi çalışma ağacı gerektiren eylemler capability kontrolünde reddedilir. Submodule bağlantısı ayrıca parent repo ve gitlink yolu üzerinden tutulur. Object ID modeli SHA-1 uzunluğunu sabitlemez; kullanılan nesne biçimi yetenek tespitinin parçasıdır.

Webview'a gerçek dosya yolları yerine işlem için opak `pathId` verilir. Host bu kimliği snapshot içindeki ham yol baytlarına bağlar. Görüntüleme metni ve işlem kimliği ayrıdır. Böylece yeni satır, Türkçe karakter veya UTF-8 olarak çözülemeyen dosya adlarının görünümü, yanlış dosyaya işlem yapılmasına dönüşmez.

```ts
type ClientRequest =
  | { protocol: 1; requestId: string; type: "status.read";
      repositoryId: string; worktreeId: string | null; generation: number }
  | { protocol: 1; requestId: string; type: "commit.prepare";
      repositoryId: string; worktreeId: string;
      snapshotId: string; message: string }
  | { protocol: 1; requestId: string; type: "plan.execute";
      planId: string; reviewToken: string };

interface OperationPlan {
  planId: string;
  repositoryId: string;
  worktreeId: string | null;
  expectedHead: ObjectId | null;
  expectedSnapshotId: string;
  expectedRefs: Array<{ ref: string; oid: ObjectId | null }>;
  expectedIndexState?: string;
  expectedDiffHashes?: Record<string, string>;
  expectedRemoteRefs?: Array<{
    endpointId: string; ref: string; oid: ObjectId | null;
  }>;
  effects: Array<"index" | "worktree" | "refs" | "objects" | "remote">;
  requiresReview: boolean;
  expiresAt: number;
}

type OperationOutcome = "succeeded" | "failed" | "conflicted"
  | "cancelled" | "partially_completed" | "outcome_unknown";

interface PushTargetResult {
  endpointId: string;
  targetRef: string;
  sourceOid: ObjectId;
  outcome: OperationOutcome;
  verified: boolean;
  observedTargetOid?: ObjectId | null;
}

interface OperationResult {
  operationId: string;
  repositoryId: string;
  worktreeId: string | null;
  outcome: OperationOutcome;
  verified: boolean;
  pushTargets?: PushTargetResult[];
  diagnosticCode?: string;
  resultingSnapshotId?: string;
}
```

Bunlar sözleşmenin dar örnekleridir; tüm alanlar çalışma zamanında şemayla doğrulanır. Mesaj uzunluğu, commit mesajı boyutu, path sayısı ve istek sıklığı sınırlandırılır. Client'ın `cwd`, executable yolu, shell metni veya keyfî ortam değişkeni göndermesine izin verilmez. `reviewToken` hostta tutulan belirli planla ilişkilidir; başka repoya, değiştirilmiş parametrelere veya süresi geçmiş plana taşınamaz.

Her yanıt request kimliği, repository/worktree hedefi ve generation taşır. Kullanıcı repo değiştirdiğinde ya da yeni snapshot üretildiğinde eski isteğin geç gelen sonucu görünümü ezemez. Yazma öncesinde snapshot ve HEAD ile işlemi etkileyen kaynak/hedef ref'ler, index durumu ve diff içerik özetleri yeniden doğrulanır. HEAD aynı kalsa bile ilgili bir önkoşul değişmişse eski plan çalıştırılmadan yenisi hazırlanır. Force-with-lease için incelenmiş remote OID planın parçasıdır; arka plan fetch bu değeri veya inceleme onayını sessizce yenilemez. Bu mekanizma dış Git süreçlerini atomik olarak engellemez, yalnızca bilinen eski durum üzerinden işlem yapılmasını azaltır.

Çoklu repo işleminin sonucu `OperationResult[]` biçimindedir. Üç repodan ikisinin push'u başarılıysa üçüncü repo hatası diğer başarıları silmez. Batch için tek bir “geri alındı” bayrağı üretilmez; her hedefin sonucu ve belirsiz kalan durumu ayrı gösterilir.

Bir remote birden fazla push adresi içeriyorsa aynı repository içinde de kısmi başarı mümkündür. `pushTargets`, gerçek endpoint ve hedef ref başına sonucu korur; üst sonuç bunlardan türetilir. Yeniden deneme öncesi her endpoint yeniden okunur ve yalnız gerekli hedefler için plan hazırlanır; bütün remote'a körlemesine tekrar gönderim yapılmaz.

<a id="bolum-10"></a>

## 10. Git süreç yürütme

GitExecutor, doğrulanmış executable ve ayrı argüman dizisiyle `spawn` kullanacaktır. `shell: false`, kontrollü `cwd` ve akış tabanlı stdout/stderr işleme temel koşuldur. Node'un asenkron child process API'si bu modeli sağlar; shell üzerinden çalıştırılan komutlar farklı kaçış ve yorumlama kuralları taşır. [Node.js child_process](https://nodejs.org/api/child_process.html).

```ts
const child = spawn(gitBinary, args, {
  cwd: resolvedExecutionDirectory,
  shell: false,
  windowsHide: true,
  env: operationEnvironment,
  stdio: ["pipe", "pipe", "pipe"],
});
```

`resolvedExecutionDirectory`, çalışma ağacı bulunan hedeflerde doğrulanmış worktree kökü, bare hedeflerde uygun Git dizinidir. Hedef türüne izin vermeyen komut, process oluşturulmadan reddedilir.

Gösterilen komut metni yalnızca insanın incelemesi içindir; yeniden ayrıştırılarak çalıştırılmaz. Branch, remote ve revision değerleri beklenen Git sözdizimine göre kontrol edilir. Dosyalar uygun komutlarda `--` sonrasında iletilir; seçili dosya işlemlerinde `--literal-pathspecs` uygulanarak `*`, `?` veya `:(...)` içeren adların beklenmedik dosyaları eşleştirmesi önlenir. Bu bayrakların davranışı [Git genel seçeneklerinde](https://git-scm.com/docs/git) belgelenmiştir.

Executable çözümlemesi başlangıçta yapılır; workspace içine bırakılmış göreli bir program adı otomatik tercih edilmez. İşlem ortamı gerekli PATH, kullanıcı dizini ve agent/helper bağlamını korurken hedefi değiştiren `GIT_DIR`, `GIT_WORK_TREE`, `GIT_INDEX_FILE` gibi girdileri denetler. Doğrulanmış repo ile çelişen ortamda süreç başlatılmaz. Ürünün özellikle geçici index kullandığı bir operasyon varsa bu ayrı, izlenen bir plan özelliğidir. Ortamın tamamı günlük için kopyalanmaz; timeout ve kimlik sorunlarında yalnızca ilgili redakte edilmiş bilgiler sunulur.

Süreç çıktısı önce Buffer olarak ele alınır. NUL ayırıcıları metne çevrilmeden bulunur; yarım kalan kayıt sonraki chunk ile tamamlanır. Porcelain v2 kayıt türü ve sabit metadata alanları ayrıldıktan sonra dosya yolu ham bayt olarak saklanır. Rename kaydının ikinci yolu ayrı NUL alanı olarak okunur. Satır sonuna veya boşluğa göre genel `split` yapılmaz. Metin alanlarında artımlı decoder kullanılır; ANSI ve terminal kontrol karakterleri Webview içinde etkisizleştirilir. Status biçimi için kaynak: [git-status](https://git-scm.com/docs/git-status).

Ham yolu JavaScript string'e kayıplı dönüştürüp Git'e geri vermek yasaktır. Destekleyen operasyonlar, Buffer içeren stdin üzerinden `--pathspec-from-file=- --pathspec-file-nul` kullanır. Örneğin staging için bu seçenekler [git-add](https://git-scm.com/docs/git-add) tarafından sağlanır. Seçilen komut veya platform için kayıpsız aktarım mümkün değilse işlem açık bir uyumluluk tanısıyla durur; yaklaşık eşleşen dosya üzerinde devam etmez. Dosya URI'sine dönüştürülemeyen adlar için editörde açma desteği de ayrıca belirtilir.

Çıktı yönetimi üç parçalıdır: parser akışı, kullanıcıya gösterilen sınırlı canlı günlük ve tanı için kısa son çıktı tamponu. Limitler byte cinsinden uygulanır. Görsel log kısaltılabilir; ancak makine çıktısı kesilerek eksik parse sonucuna “başarılı” denemez. Büyük sorgular sayfalanır veya kullanıcıya açıklanan sınıra ulaşınca kontrollü durdurulur. Stdin yazma hatası, process başlatma hatası, exit code, signal ve stream kapanışı ayrı kaydedilir; yalnızca `exit` olayını görmek tüm çıktının alındığı anlamına sayılmaz.

Arka plan durum sorgusu `git --no-optional-locks status --porcelain=v2 -z --branch` biçiminde çalışır. Git status normalde index istatistiklerini yenileyebildiğinden resmî belge arka plan kullanımında optional lock'ların kapatılmasını önerir. Bu seçenek değiştirici işlemlerin zorunlu kilitlerinin yerine geçmez. [Status background refresh](https://git-scm.com/docs/git-status#_background_refresh).

Hook, credential helper ve imza davranışı kullanıcı Git yapılandırmasına uyumlu yürütülür; hata çıktığında otomatik `--no-verify`, imza kapatma veya güvenlik ayarı gevşetme yapılmaz. Ürünün kendi diff görüntüleme sorguları `--no-ext-diff --no-textconv` ile harici diff/textconv çalıştırmayı kapatır. Seçenekler [git-diff](https://git-scm.com/docs/git-diff) belgesindedir. Salt okunur görünen komutların yapılandırma veya yardımcı süreçler üzerinden kod çalıştırabileceği dikkate alınır. Özel komut alanı, izinli operasyon şablonlarını açık parametrelerle sunar; serbest terminal kullanımından sonra durum yeniden okunur ve terminal işlemi uygulamanın doğrulanmış planı gibi raporlanmaz.

Zaman aşımı ve iptal, başarısızlıkla eş anlamlı değildir. Push sunucuda tamamlanıp bağlantı kopmuş olabilir; yerel süreç sonlandırıldığında bazı dosyalar değişmiş olabilir. Executor önce hedefli sonlandırma ister, gerekli platform davranışıyla kendi süreç ağacını ele alır, ardından repo durumunu doğrulatır. Başka uygulamaların Git süreçlerini topluca öldürmez. Sonuç belirlenemiyorsa `outcome_unknown` döner ve otomatik tekrar çalıştırma engellenir. Tekrar deneme, önceki girişimin etkisi netleştirildikten sonra yeni bir plan olur.

<a id="bolum-11"></a>

## 11. İşlem kuyruğu ve eşzamanlılık

Kuyruk repo klasör adına göre değil, işlemin dokunduğu kaynaklara göre düzenlenecektir. `commonDir` ortak referanslar ve nesneler için; `worktreeId` index ve çalışma dosyaları için kilit anahtarıdır. 1.0'ın güvenilir başlangıç politikası, aynı commonDir altında değiştirici işlemleri seri yürütmektir. İleride daha fazla paralellik ancak operasyon bazında kanıtlanmış kaynak ayrımıyla açılır. Bağımsız repolar, global süreç ve ağ eşzamanlılık limitleri içinde paralel çalışabilir.

| İşlem sınıfı | Örnek | Zamanlayıcı davranışı |
|---|---|---|
| Gözlem | Status, commit metadata, refs okuma | Sınırlı paralellik; eski sorgu iptal edilebilir |
| Worktree/index değişikliği | Stage, restore, commit, checkout | İlgili commonDir üzerinde seri değiştirici kuyruk |
| Ortak Git verisi değişikliği | Fetch, branch/tag güncelleme, worktree ekleme | Aynı commonDir altında çakışan işleri bekletme |
| Uzak durum değişikliği | Push, remote branch silme | Açık remote/ref hedefi ve doğrulama adımı |
| Birleşik işlem | Pull, rebase, seçili repolara fetch/push | Alt adımlar, ayrı sonuçlar ve duraklama noktaları |

Fetch “sadece ağdan okuma” sınıfına alınmaz; nesneleri ve yerel referansları güncelleyebilir. Ref veya graph önbelleği fetch sonrasında geçersizleştirilir. [git-fetch](https://git-scm.com/docs/git-fetch).

İşlem yaşam döngüsü `queued → validating → running → verifying → terminal` olarak tanımlanır. Kullanıcı seçimi gereken durum `awaiting-user`, Git çatışması ise repo üzerinde devam eden bir operasyon olarak tutulur. Bir komut çağrısının `conflicted` sonucu, repo üzerindeki merge/rebase oturumunun bittiği anlamına gelmez; continue/abort adımları aynı oturumla ilişkilidir. Extension host yeniden açıldığında journal'daki “running” kaydı otomatik yeniden yürütülmez; disk üzerindeki gerçek durumla uzlaştırılır. Commit sonrası push başarısızsa commit mevcut kalır ve arayüz bunu ayrı sonuç olarak gösterir.

Kuyruk yalnızca Git Orchestrator'un başlattığı işlemleri düzenler. Yerleşik Git eklentisi, terminal, başka VS Code penceresi veya başka araç bu kuyruğa tabi değildir. Git'in kendi kilitleri, işlem öncesi kontrolleri ve işlem sonrası doğrulama birlikte kullanılır. `index.lock` bulunduğunda otomatik silinmez; işlem sürüyor mu, eski lock mu, başka süreç mi soruları tanı akışında ele alınır. Dosya sistemi olaylarıyla edinilen “değişmedi” bilgisi de kesin atomiklik garantisi sayılmaz.

Öncelik kullanıcı işlemi, görünür ekran sorgusu ve arka plan yenilemesi sırasındadır. Aynı hedefe gelen refresh istekleri birleştirilir. İptal edilmiş sorgunun geç sonucu generation kontrolünden geçemez. Tekrarlı buton tıklamalarında request kimliği ve etkin operasyon eşleştirmesi kullanılır; ağ veya crash sonrasında bunun “tam bir kez çalıştırma” garantisi olduğu iddia edilmez.

<a id="bolum-12"></a>

## 12. Repo keşfi, durum ve önbellek

Keşif, açık workspace klasörleriyle başlar. Kullanıcının eklediği repo konumları ve isteğe bağlı yerleşik Git adaptörü sonucu genişletir. Tüm home dizini taranmaz. İç içe keşif; derinlik, klasör sayısı ve süre bütçesiyle sınırlandırılır; bağımlılık ve build dizinleri varsayılan dışlama listesine alınır. Manuel ekleme açık bir kullanıcı tercihi olarak kalır.

`.git` her zaman dizin kabul edilmez. Linked worktree ve submodule yerleşimleri Git üzerinden çözülür. Root, gitDir ve commonDir için `rev-parse`; worktree listesi için makineye uygun `worktree list --porcelain -z` kullanılır. Desteklenen seçenekler teknik keşifte belirlenen Git tabanıyla doğrulanır. Symlink'ler ve platforma özgü yol eşitliği dikkate alınır; tüm yolları küçük harfe çevirerek kimlik üretme yapılmaz. Kaynaklar: [rev-parse](https://git-scm.com/docs/git-rev-parse), [worktree](https://git-scm.com/docs/git-worktree).

Bare repo, boş repo, detached HEAD, shallow clone ve partial clone farklı yetenek durumlarıdır. Örneğin bare repoda çalışma dosyası/staging ekranı açılmaz. Shallow geçmişin bittiği yer gerçek kök commit gibi gösterilmez. Partial clone'da bulunmayan obje için arka plan okumasının habersiz ağ indirmesi başlatmaması gerekir; desteklenen Git yetenekleriyle yerel bulunabilirlik denetlenir, gerekli indirme kullanıcı işlemi olarak görünür olur. [Git lazy-fetch seçeneği](https://git-scm.com/docs/git), [partial clone tasarımı](https://git-scm.com/docs/partial-clone).

Durum modeli staged, unstaged, untracked, conflict ve Git operasyon durumunu ayrı tutar. Aynı dosya hem staged hem unstaged olabilir. Arayüzde seçili dosya checkbox'ı, Git index'e yazıldığı anlamına gelmez; staging işlemi tamamlandığında yeni snapshot yayınlanır. Kirli dosyalar, sürmekte olan merge/rebase ve kaydedilmemiş editör buffer'ları commit planında görünür olmalıdır. Diskteki içerikle editör buffer'ının aynı olduğu varsayılmaz; gerektiğinde kaydetme tercihi kullanıcıya bırakılır.

Önbellek iki gruptur. Commit/tree/blob gibi Object ID ile adreslenen içerik, yerel cache bütçesi içinde uzun süre saklanabilir. HEAD, refs, index, worktree status ve remote takip bilgileri değişkendir; generation, kaynak olayları ve zaman damgasıyla geçersizleştirilir. Aynı branch adından okunan içerik, branch değiştiğinde eski Object ID üzerinden yanlış sunulmaz. Repo silinmesi, taşınması veya erişimin kesilmesi ayrı durumdur; son snapshot yeni veriymiş gibi gösterilmez.

Filesystem watcher olayları debounce edilir ve sorgu tetikleyicisi olarak kullanılır; eksiksiz gerçeklik kaynağı sayılmaz. Pencere odağa dönünce, kullanıcı refresh yaptığında ve her mutasyondan sonra durum uzlaştırılır. Uzak dosya sistemlerinde polling daha seyrek ve görünür repo odaklı çalışır. Graph sorguları seçili refs ve cursor ile sayfalanır; devam eden sayfalama sırasında refs değişirse sonuçların hangi snapshot'a ait olduğu korunur veya sorgu yeniden başlatılır.

Ahead/behind sayıları yerel remote-tracking refs'e dayanıyorsa son fetch zamanı yanında gösterilir. Ekranın açık olması uzaktaki sunucunun güncel durumunun bilindiği anlamına gelmez. Bu ayrım, otomatik ağ çağrısını zorunlu kılmadan anlaşılır bir kullanıcı deneyimi sağlar.

<a id="bolum-13"></a>

## 13. Remote geliştirme ve kimlik doğrulama

Manifest `extensionKind: ["workspace"]` olarak düzenlenecektir. Böylece çekirdek ve Git süreçleri yerel workspace'te yerelde; SSH, WSL veya Dev Container workspace'inde ilgili uzak ortamda çalışır. Webview'ın yerel pencerede görünmesi Git'in yerel bilgisayarda çalıştığı anlamına gelmez. [Remote Extensions rehberi](https://code.visualstudio.com/api/advanced-topics/remote-extensions) bu çalışma ayrımını tanımlar.

Her operasyonun bağlamında host türü, repo konumu, seçili Git executable ve sürümü bulunur. Yerel ile uzak repo listeleri yanlış bir ortak dosya sistemi altında birleştirilmez. Aynı yol metni iki hostta farklı kimliktir. Açık workspace'in hostundan erişilemeyen repo için ilgili ortamı açma seçeneği sunulur; arka planda kendi SSH tünelimiz veya ikinci bir uzak yürütme sistemi kurulmaz.

Browser-only `vscode.dev`/`github.dev` hostunda sistem executable veya child process çalıştırılamadığı için tam GitExecutor kullanılamaz. Bu ortamda destek durumu açık gösterilir. Tarayıcı arayüzünün arkasında Codespaces gibi uzak Node extension host bulunması ayrı durumdur ve uyumluluk matrisinde test edilir. [Web Extensions](https://code.visualstudio.com/api/extension-guides/web-extensions).

Git transport kimliği ile GitHub/GitLab API oturumu ayrı tasarlanır. Clone, fetch ve push mümkün olduğunca kullanıcının mevcut SSH agent, credential helper ve Git ayarlarını kullanır. PR ekranı için alınan sağlayıcı API tokenı, bilinçli bir entegrasyon olmadan Git transport parolası yerine geçirilmez. Credential helper protokolü [gitcredentials](https://git-scm.com/docs/gitcredentials) belgesindedir.

Arka plan fetch bir parola diyalogu döngüsü oluşturmaz. Etkileşim gerektiği anlaşılırsa arka plan işi durur; kullanıcı başlatmalı kimlik doğrulama akışı açılır. Askpass köprüsü gerekiyorsa çalışma süresiyle sınırlı, dar yetkili ve hostta yürütülen bir bileşen olur. Parola/token argv'ye, Webview mesajına veya operation loguna konmaz. Uygulamanın kendisinin saklaması gereken sırlar VS Code `SecretStorage` üzerinden tutulur; settings ve JSON cache kullanılmaz. [VS Code SecretStorage](https://code.visualstudio.com/api/references/vscode-api#SecretStorage).

SSH host key hataları otomatik kabul, `StrictHostKeyChecking=no` veya TLS doğrulamasını kapatma ile çözülmez. Tanı ekranı kimlik, bağlantı ve yetki sorunlarını ayırır. GPG/SSH commit imzalama sorununda da mevcut anahtar ve agent bağlamı açıklanır; imzasız commit ancak kullanıcının açık işlem seçimi olur.

<a id="bolum-14"></a>

## 14. Ayarlar, kayıt ve gizlilik

Ayarlar, görünüm tercihleri ile yürütme yetkilerini ayrı kapsamlarda tutacaktır. Repo içinden gelen bir ayar Git executable'ını, komut şablonunu veya log hedefini sessizce değiştiremez. Güvenli varsayılanlar ilk açılışta uygulanır; gelişmiş kullanıcı kendi workflow'unu açıkça değiştirebilir.

| Ayar grubu | Örnek | Kural |
|---|---|---|
| Görünüm | Yoğunluk, kolonlar, graph düzeni | Kullanıcı/workspace tercihi |
| Keşif | Tarama derinliği, dışlanan dizinler | Bütçe kontrollü; sistem çapında otomatik tarama yok |
| Yürütme | Git yolu, süreç limiti, timeout | Kullanıcı veya ilgili host kapsamında doğrulama |
| Ağ | Otomatik fetch, sıklık, remote seçimi | Açık tercih ve görünür son çalışma zamanı |
| Günlük | Saklama süresi, boyut, tanı seviyesi | Üst limitli, yerel ve temizlenebilir |
| Kurtarma | İşlem öncesi koruma politikası | Kullanıcı işini korumaya yönelik planla ilişkili |

Başlangıç için log saklama bütçesi 7 gün ve toplam 20 MiB olarak önerilir; ölçüm ve kullanıcı testleriyle kesinleştirilir. Bu bütçe kurtarma için oluşturulmuş koruma kayıtlarının otomatik silinme politikası değildir. Kurtarma materyali, kullanıcıya belirtilen ayrı saklama ve temizleme kurallarıyla yönetilir. UI tercihleri, yeniden üretilebilir cache ve kurtarma verisi farklı depolama alanlarında tutulur; sürümlü şema ve migration uygulanır.

Journal operasyon kimliği, hedefin opak kimliği, zamanlar, durum geçişleri, redakte edilmiş argüman özeti, exit code ve doğrulama sonucunu kaydeder. Tam `process.env`, tam `git config --list`, credential helper çıktısı, özel anahtar içeriği veya tokenlı URL kaydedilmez. Kimlik teşhisinde gerekli anahtarlar tek tek okunur; hassas değer yerine varlık ve kaynak bilgisi gösterilir. Ortam karşılaştırması da yalnızca Git yolu, sürüm ve ilgili değişkenlerin redakte edilmiş durumuyla sınırlıdır.

Webview mesajları, hata metinleri ve commit açıklamaları güvenilmeyen içerik sayılır. HTML çalıştırılmaz; nonce/CSP ve kısıtlı `localResourceRoots` kullanılır. Dış bağlantılar kullanıcı eylemiyle ve şema/host doğrulamasıyla açılır. Yerel Webview içeriğinin ağdan keyfî script yüklemesi engellenir. [Webview güvenlik önerileri](https://code.visualstudio.com/api/extension-guides/webview#security).

Varsayılan çalışma yereldir; kod, diff, dosya yolu veya commit mesajı dış hizmete gönderilmez. Sonradan eklenecek AI ve sağlayıcı entegrasyonları hangi içeriği nereye göndereceğini işlem bağlamında belirtmelidir. Telemetri eklenirse ayrı ürün kararı ve açık ayar olur; VS Code telemetri tercihlerine uyulur. Tanı paketi dışa aktarımı öncesinde kullanıcı içerik önizlemesini görür; otomatik issue veya mesaj gönderimi yapılmaz.

Ürün hiçbir “temizle”, “yenile” veya “onar” eyleminin arkasına örtülü stash, reset, checkout, dosya silme ya da force push yerleştirmez. Kaydedilmiş ve kaydedilmemiş çalışma, index durumu ve mevcut Git operasyonu planın girdisidir. Koruma tamamlanamıyorsa değiştirici adım başlamaz; belirsiz sonuç varsa başarılı onarım etiketi verilmez. Bu davranış bütün modüllerin ortak kabul koşuludur.

<a id="bolum-15"></a>

## 15. Değişiklik hazırlama ve commit

Bu bölümdeki davranışlar Git Orchestrator v1.0 uygulama gereksinimleridir. Değişiklik ekranı, seçilen repository ve worktree için **hazırlanmamış**, **hazırlanmış**, **izlenmeyen** ve **çatışmalı** dosyaları ayrı gösterecektir. Aynı dosya hem hazırlanmış hem hazırlanmamış değişiklik taşıyabilir; iki satırın karşılaştırma kaynakları farklıdır. Commit içeriği index üzerinden açıklanacak, çalışma dosyasının son haliyle karıştırılmayacaktır. Dosya kaydetmek, stage yapmak ve commit oluşturmak ayrı işlemler olacaktır. [Git add](https://git-scm.com/docs/git-add) ve [Git commit](https://git-scm.com/docs/git-commit) bu ayrımın temelidir.

### 15.1. Dosya ve satır düzeyinde hazırlama

**Kullanım:** Kullanıcı tek dosyayı, dosya grubunu, bir değişiklik bloğunu veya seçtiği satırları commit hazırlığına alır. Önkoşul; doğru worktree'nin seçilmesi, dosyanın çatışmalı olmaması ve görünen karşılaştırmanın güncel olmasıdır. Yeni metin dosyalarının seçili satırları da desteklenecek; tüm dosyanın gizlice hazırlanması kabul edilmeyecektir.

Her karşılaştırma; repository kimliği, özgün dosya yolu, index blob OID'si, çalışma içeriğinin özeti, ilgili HEAD ve görüntü sürümüyle ilişkilendirilecektir. Seçili blok bu anlık görüntüden üretilecek ve bağlamıyla birlikte `hunkHash` taşıyacaktır. İşlem öncesinde kaynaklar yeniden okunacak; dosya veya index değişmişse `STALE_DIFF` sonucu verilip seçim yenilenecektir. Kullanıcıya gösterilmeyen yeni satırlar eski seçime otomatik eklenmeyecektir. Kaydedilmemiş editör tamponu varsa önce hangi içeriğin hazırlanacağı açıklanacaktır.

Kısmi hazırlama için üretilen patch, uygun bağlam ve dosya başlıklarıyla index'e uygulanacaktır. `git apply --cached --check` ön kontrolü yapılacak; uygulama aşamasında kaynakların güncelliği tekrar değerlendirilecektir. Kontrol ile uygulama arasında dış süreçlerin değişiklik yapabileceği unutulmayacak; Git hatası zorla uygulanarak aşılmayacaktır. Kısmi unstage ters patch üzerinden aynı doğrulamaları kullanacaktır. [Git apply](https://git-scm.com/docs/git-apply)

Binary dosya, symlink, izin değişikliği, gitlink ve rename işlemleri kendi türleriyle gösterilecektir. Satır seçiminin anlamlı olmadığı içerikte dosya düzeyinde işlem sunulacaktır. CRLF/LF, dosya sonundaki newline, Unicode ve özel karakterli yollar korunacak; patch görüntü metninden kayıplı biçimde yeniden üretilmeyecektir.

### 15.2. Commit ve amend sözleşmesi

Commit önizlemesi repository, branch, hazırlanmış dosyalar, mesaj, etkin author/committer ve imzalama tercihini gösterecektir. Mesaj shell komutuna birleştirilmeyecek; dosya veya standart girdi üzerinden aktarılacaktır. Hook ve imza hataları kendi aşamalarıyla raporlanacak; başarı elde etmek için `--no-verify` veya imzasız commit otomatik kullanılmayacaktır.

Amend ekranı değiştirilecek commit OID'sini ve yayımlanmış olabilecek tarihçeye etkisini gösterecektir. İşlem öncesi HEAD değişmişse plan geçersizleşecektir. Başarıda yeni commit, ebeveynleri ve kalan staged/unstaged durum yeniden okunacaktır. Commit başarılı, sonraki push başarısız olduğunda iki sonuç ayrı kalacaktır. Boş repository'nin ilk commit'i ve açıkça seçilen boş commit desteklenecektir.

Hook'lar mesajı veya index içeriğini değiştirebildiğinden gerçek commit ağacı ve mesajı onaylanan anlık görüntüyle karşılaştırılacaktır. Sapma varsa oluşturulmuş commit yok sayılmayacak; kullanıcı değişen içeriği görecek ve gönderim inceleme için duracaktır. Hook sırf kontrol amacıyla ikinci defa çalıştırılmayacaktır. Kabul ölçütü, commit kapsamının doğrulanması veya sapmanın açık raporlanması; hazırlanmamış değişikliklerde beklenmeyen etkilerin görünür olmasıdır. [Git hooks](https://git-scm.com/docs/githooks)

<a id="bolum-16"></a>

## 16. Geçmiş grafiği ve karşılaştırma

Geçmiş grafiği, gerçek commit OID'leri ve ebeveyn ilişkilerinden oluşturulacaktır. Kullanıcı branch, remote branch, tag, yazar, tarih, mesaj ve dosya yolu üzerinden filtreleme yapabilecektir. **Commit geçmişi** repository nesnelerini; **işlem günlüğü** eklentinin çalıştırdığı komutları temsil edecektir. Başarısız push işlem günlüğünde görünür; tek başına yeni commit düğümü oluşturmaz. [Git log](https://git-scm.com/docs/git-log)

### 16.1. Grafik veri sözleşmesi

Her düğüm tam OID, ebeveyn OID'leri, author/committer bilgileri, zamanlar ve ref etiketleri taşıyacaktır. Kısaltılmış OID yalnız görüntüleme içindir. SHA uzunluğu sabit varsayılmayacaktır. Ref etiketleri, son sorgulama zamanını taşıyan ayrı anlık görüntüden gelecektir. Remote branch etiketi sunucunun o andaki durumunun garantisi olarak sunulmayacaktır.

Sayfalama ve görünür satır sanallaştırması zorunludur. Yüklenmemiş ebeveynlere uzanan çizgiler devam işareti taşıyacak; bağlantı bilinmeden iki commit birleştirilmeyecektir. Filtre değiştiğinde eski isteklerin sonuçları yeni grafiğe karışmayacaktır. Shallow repository, eksik nesne veya erişilemeyen tarihçe açık durum olarak gösterilecektir. Büyük repository'de bütün commit'lerin baştan belleğe alınması gerekmeyecektir.

### 16.2. Karşılaştırma akışı

**Önkoşul:** Kullanıcı iki açık kaynak seçer: commit, branch ucu, index veya çalışma ağacı. İşlem bunları mümkün olduğunda değişmez OID'lere çözer. Sonuç dosya listesi, eklenen/silinen satır sayıları ve dosya karşılaştırmasıdır. Kullanıcı ref adıyla açılmış bir karşılaştırmayı yenilediğinde hareket eden branch'in yeni OID'si ayrıca gösterilir.

Commit kümesi karşılaştırması ile iki ağaç arasındaki fark farklı seçenekler olacaktır. `A..B` ve `A...B` sözdizimlerinin `log` ve `diff` içindeki anlamları aynı kabul edilmeyecektir. Ortak atadan karşılaştırmada kullanılan merge-base gösterilecek; birden fazla uygun temel bulunursa sessiz seçim yapılmayacaktır. [Git diff](https://git-scm.com/docs/git-diff)

Merge commit detayında birinci, ikinci ve varsa diğer ebeveynler ayrı seçilecektir. Kullanıcı hangi ebeveyne göre patch gördüğünü bilecektir. Combined diff görünümü ayrıca etiketlenecektir. Büyük veya binary içerik için özet ve isteğe bağlı yükleme sunulacak; kesilmiş çıktı tam karşılaştırma gibi gösterilmeyecektir. Kabul ölçütü, aynı OID'ler için yeniden açılan karşılaştırmanın tutarlı olması ve görünüm yenilemesinin kullanıcı seçimlerini yanlış kaynağa taşımamasıdır.

<a id="bolum-17"></a>

## 17. Branch, remote ve tag

Branch yönetimi; oluşturma, geçiş, yeniden adlandırma, silme, upstream atama ve yerel/uzak branch karşılaştırmasını kapsayacaktır. Adlar Git kurallarıyla doğrulanacak; oluşturma kaynağı ve silinecek ref açıkça gösterilecektir. Başka worktree'de kullanılan branch için Git kısıtları korunacaktır. Birleştirilmemiş commit taşıyan branch silme işlemi, erişilebilirlik ve kurtarma kapsamını içeren ayrı önizleme gerektirecektir. [Git branch](https://git-scm.com/docs/git-branch)

### 17.1. Remote ve indirme işlemleri

Remote ekleme, URL düzenleme, yeniden adlandırma ve kaldırma desteklenecektir. Fetch URL'si ile push URL'si ayrılacak; remote'un birden fazla gönderim adresi varsa hedefler önizlemede listelenecektir. Kullanıcı kimlik bilgileri URL veya log içine yazılmayacaktır. Clone/init akışında hedef klasör, mevcut içerik, iç içe repository ihtimali ve seçilen başlangıç seçenekleri doğrulanacaktır.

Fetch, pull ve push ayrı eylemlerdir. Fetch'in remote-tracking ref'leri ve yerel nesne veritabanını değiştirdiği işlem kaydına yansıtılacaktır. Prune ayrıca seçilecek; silinecek takip ref'leri gösterilecektir. Pull akışı seçilmiş remote/branch ile başlatılacak; fast-forward, merge veya rebase stratejisi açıklanacaktır. Dallanmış tarihçede başarısız işlem otomatik olarak başka stratejiyle yeniden çalıştırılmayacaktır. [Git fetch](https://git-scm.com/docs/git-fetch), [Git pull](https://git-scm.com/docs/git-pull)

### 17.2. Gönderim sözleşmesi

Push planı en az repository, remote, maskelenmiş gerçek hedef adresi, **kaynak ref/OID**, **hedef ref**, upstream tercihi ve gönderilecek commit aralığını taşıyacaktır. Örneğin yerel `refs/heads/feature/ui` kaynağının uzaktaki `refs/heads/review/ui` hedefine gitmesi açıkça görülecektir. Kullanıcı seçimi tamamlandıktan sonra `push.default` nedeniyle hedefin belirsizleşmesine izin verilmeyecektir.

Normal gönderimde non-fast-forward reddi korunacaktır. Tarihçe yeniden yazma işlemi, hedefte gözlemlenen OID ve kaybolabilecek commit'lerin önizlemesiyle ayrıca onaylanacaktır. Bu işlemde `--force-with-lease=<hedef-ref>:<expectedOID>` biçimi kullanılacaktır. Beklenen OID arka plan fetch sonrası sessiz güncellenmeyecek; lease uyuşmazlığında yeni önizleme gerekecektir. Lease, kullanıcının yanlış tarihçe seçimini kendiliğinden düzeltmez. [Git push](https://git-scm.com/docs/git-push)

Tag ekranı lightweight ve annotated tag'leri ayıracak; oluşturma kaynağı, mesaj ve imza seçimi gösterecektir. Yerel tag oluşturmak ile remote'a göndermek ayrı adımlardır. Var olan tag'i taşıma veya uzaktan silme hedef OID doğrulaması ve açık etki önizlemesi gerektirir. Toplu gönderimde her repository ve her hedef için sonuç tutulacak; bağımsız repository'ler arasında atomik başarı sözü verilmeyecektir. Kabul ölçütü, kullanıcının görmediği branch, tag veya ikinci remote adresine gizli gönderim yapılmamasıdır.

<a id="bolum-18"></a>

## 18. Merge ve conflict çözümü

Merge ekranı mevcut branch'i hedef, seçilen branch/OID'yi kaynak olarak gösterecektir. Önkoşullar; uygun HEAD, mevcut operasyonun tamamlanmış olması ve çalışma/index değişikliklerinin seçilen yöntemle uyumudur. Varsayılan akış temiz çalışma alanı gerektirecek; korunması gereken değişiklikler için ayrı commit veya açık kapsamlı stash seçeneği sunulacaktır. Kirli çalışma ağacında başarısız merge'i abort etmenin bütün eski değişiklikleri yeniden kuracağı varsayılmayacaktır. [Git merge](https://git-scm.com/docs/git-merge)

### 18.1. Merge planı

Fast-forward-only, normal merge, merge commit zorlayan seçenek ve squash birleştirme ayrı açıklanacaktır. Squash sonucunun normal merge ebeveyn ilişkisini kaydetmediği gösterilecektir. Önizleme; kaynak/hedef OID'leri, olası dosya etkileri ve seçilen yöntemi taşır. Önizleme sırasında gerçek merge çalıştırılıp sonuç sonradan geri alınmayacaktır. Uygulamada HEAD veya kaynak değişmişse plan yenilenecektir.

Çatışma çıkması, operasyonun izlenebilir bir ara durumudur. Kullanıcı çözülmemiş dosyaları, rename/delete ve binary çatışmalarını ayrı görecektir. Dosya başına base, mevcut taraf, gelen taraf ve sonuç içeriği ilişkilendirilecektir. Görsel çözüm araçları VS Code'un desteklenen yüzeyleriyle bütünleşecek; native merge editörüne erişim yöntemi desteklenen sürümlerde doğrulanacaktır. Erişim bulunmadığında dosya karşılaştırmaları ve sonuç düzenleme yolu kullanılabilir kalacaktır. [VS Code conflict çözümü](https://code.visualstudio.com/docs/sourcecontrol/merge-conflicts)

### 18.2. Çözüm ve devam

Bir dosyada conflict işaretlerinin kalmaması tek başına çözüm kanıtı değildir. Sonuç kaydedilecek, kullanıcı çözümü stage edecek ve index'in unmerged kayıtları yeniden denetlenecektir. “Tümünü çözülmüş say” işlemi dosya içeriğini sessiz değiştirmeyecektir. Rebase sırasında ours/theirs taraflarının anlamı normal merge'den farklı olabildiği için düğmeler gerçek commit/OID etiketleri taşıyacaktır. [Git rebase](https://git-scm.com/docs/git-rebase)

Devam, durdurma ve abort eylemleri mevcut operasyon türüne göre sunulacaktır. Abort öncesi çözüm sırasında üretilen yeni değişikliklerin etkisi gösterilecektir. Başarı; beklenen ebeveyn ilişkisi, temizlenmiş operasyon durumu ve dosya/index sonuçlarıyla doğrulanacaktır. Kabul ölçütü, çözüm ekranının seçimi yanlış tarafa uygulamaması ve tamamlanmamış merge'in başarılı commit gibi gösterilmemesidir.

<a id="bolum-19"></a>

## 19. Rebase, cherry-pick, revert ve stash

Bu işlemler v1.0'ın zorunlu kapsamındadır. Hepsi başlangıç durumu, seçilmiş commit'ler, devam eden adım ve sonuç OID'lerini koruyan operasyon kayıtlarıyla yönetilecektir. Yeniden yükleme sonrasında Git'in gerçek durumu okunacak; yalnız önceki UI kaydına dayanılarak işlem sürdürülmeyecektir.

### 19.1. Rebase ve interactive rebase

Rebase planı taşınacak commit aralığı, eski taban, yeni taban ve etkilenen branch'i gösterecektir. `--onto` kullanımı kaynak aralığını görünür kılacaktır. Yayımlanmış tarihçe ihtimali ve sonraki gönderimin gerektirebileceği davranış açıklanacaktır. `pick`, `reword`, `edit`, `squash`, `fixup`, `drop` ve yeniden sıralama görsel editörden yönetilecektir. İlk satırda geçersiz squash, tekrarlanan/eksik commit ve plan dışı OID engellenecektir.

Kontrollü sequence-editor akışı şu şekilde uygulanacaktır:

1. Önkoşullar, başlangıç OID'leri ve kurtarma kapsamı kaydedilir; kullanıcı rebase oturumunu başlatır.
2. Yalnız ilgili Git alt sürecine `GIT_SEQUENCE_EDITOR` atanır. Yardımcı, Git'in oluşturduğu gerçek todo dosyasını doğrulanmış oturum kimliğiyle uygulamaya iletir.
3. Kullanıcı bu gerçek planı düzenler. Helper yalnız doğrulanmış todo yoluna, izin verilen komut/OID yapısıyla yazabilir. Plan onayı alınmadan commit'lerin yeniden oynatılmasına geçilmez.
4. Mesaj düzenlemeleri ayrı kontrollü editor köprüsünden geçer. Reword metni, dosya adı veya branch adı yürütülebilir komut metnine eklenmez.
5. Çatışma, edit durağı, boş commit veya hook hatasında akış bekleyen duruma geçer. Continue, skip ve abort etkileri ayrı gösterilir.

Sequence-editor değeri Git tarafından shell bağlamında yorumlanabildiğinden, sabit paketlenmiş launcher ve platforma uygun kaçış uygulanacaktır; kullanıcı girdisi bu değere katılmayacaktır. Genel Git ayarları değiştirilmeyecektir. [Git rebase](https://git-scm.com/docs/git-rebase)

Helper, kullanıcının PATH'inde ayrıca `node` bulunduğunu varsaymayacaktır. WP-01'de yerel Electron extension host ile uzak Node host için kullanılabilir runtime/launcher adaptörü doğrulanacaktır. Gerekirse küçük platforma özgü yardımcı dağıtılır; seçilen yöntem, dosyalar ve yürütme izinleri VSIX paket sözleşmesine yazılır. Boşluklu kurulum yolu, Windows shell kaçışları, uzak host ve helper kapanması test edilmeden interactive rebase tamamlanmış sayılmaz.

Merge yapısını koruma seçeneğinde Git'in ürettiği label/reset/merge satırları yapısal kayıt olarak korunacaktır. Editör desteklemediği todo satırını sessiz silmeyecek veya çalıştırmayacaktır. Serbest `exec` komutu eklemek, ayrıca görünür yürütme yetkisi gerektiren uzman işlemi olacaktır. Helper kapanırsa bekleme sonlandırılacak, Git durumu yeniden okunacak ve kullanıcıya kurtarılabilir oturum sunulacaktır. Operasyon işaretleri elle silinmeyecektir.

### 19.2. Cherry-pick ve revert

Cherry-pick seçilen commit değişikliklerini hedef HEAD üzerine uygular; kullanıcı sıra ve kaynak OID'lerini görür. Temiz başlangıç, boş commit politikası ve çatışma akışı doğrulanır. Merge commit için mainline ebeveyn numarası zorunlu seçimdir; ebeveynin OID'si ve ona göre patch gösterilir. `-m 1` örtük varsayım yapılmaz. [Git cherry-pick](https://git-scm.com/docs/git-cherry-pick)

Revert ekranı yeni ters değişiklik commit'i oluşturacağını açıklayacaktır. Merge revert için ebeveyn seçimi ve gelecekte aynı tarihçenin yeniden birleştirilmesine etkisi ayrıca gösterilecektir. Birden fazla commit'te uygulanacak sıra önizlenir. Çatışmada tamamlanan ve bekleyen adımlar ayrılır. [Git revert](https://git-scm.com/docs/git-revert)

### 19.3. Stash yönetimi

Stash oluşturma, içerik inceleme, apply, pop, branch oluşturma ve silme desteklenecektir. Kapsam; tracked, untracked, ignored ve staged durum açısından açıklanacaktır. Varsayılan stash'in bütün dosyaların yedeği olduğu söylenmeyecektir. Apply stash'i korur; pop sonrası çatışma varsa kayıt silinmediği doğrulanacaktır. Drop öncesi stash OID'si yeniden eşleştirilecek; değişmiş `stash@{n}` sırası başka kaydı sildirmeyecektir. Submodule içindeki değişiklikler ayrı değerlendirilir. [Git stash](https://git-scm.com/docs/git-stash)

Kabul ölçütü; bütün bu akışların çatışma, iptal ve yeniden açılma durumunda gerçek Git durumuyla uyuşması; kullanıcının edit/reword içeriğinin kaybolmaması ve seçilmeyen commit'in sıraya eklenmemesidir.

<a id="bolum-20"></a>

## 20. Worktree, submodule ve LFS

Worktree ekranı branch, HEAD, yol, erişilebilirlik ve kilit açıklamasını gösterecektir. Var olan veya yeni branch üzerinden worktree oluşturma, ayrı VS Code penceresinde açma, taşıma ve kaldırma desteklenecektir. Kaldırma öncesinde staged/unstaged/untracked içerik ve yayımlanmamış commit'ler incelenecektir. Kaybolmuş dizin ile geçici erişilemeyen disk ayrılacak; prune otomatik bakım adıyla uygulanmayacaktır. Git worktree kilidi operasyon kuyruğunun mutex'i olarak kullanılmayacaktır. [Git worktree](https://git-scm.com/docs/git-worktree)

### 20.1. Submodule işlemleri

Submodule; ana repository içindeki dosya klasörü ve ayrı repository ilişkisini birlikte gösterecektir. Ana projenin kaydettiği gitlink OID'si, alt repository HEAD'i ve iç değişiklikleri ayrı alanlardır. Initialize/update işlemi hedef yolları, recursive kapsamı ve kullanılacak adresleri önizleyecektir. Kaydedilmiş commit'e güncelleme ile remote branch'in sonuna ilerleme farklı eylemler olacaktır.

Varsayılan checkout güncellemesinde detached HEAD oluşabileceği açıkça gösterilecektir. Alt projede commit oluşturma ve gönderme tamamlanmadan ana projenin yalnız gitlink değişikliğini göndermesi incelenecektir; erişilemeyen alt commit ihtimali raporlanacaktır. Çatışma çözümünde hangi alt commit'in seçildiği görünür olacaktır. İç değişiklikler ana projenin stash veya yedeğine otomatik dahil kabul edilmeyecektir. [Git submodule](https://git-scm.com/docs/git-submodule)

### 20.2. LFS kapsamı

LFS kullanan repository algılanacak; ilgili host'ta Git LFS kurulumu, pointer dosyası ve gerçek içerik durumu ayrıştırılacaktır. Normal stage/commit/checkout/push akışları mevcut Git LFS filtreleri ve hook'larıyla çalışacaktır. Gerekli nesneleri indirme ve aktarım hatalarını gösterme desteklenecek; eksik LFS kurulumu hook atlanarak aşılmayacaktır. [Git LFS](https://git-lfs.com/)

Git object bütünlüğü ile LFS nesnesinin erişilebilirliği farklı teşhisler olacaktır. Kullanıcı büyük dosyada pointer metni mi gerçek içerik mi gördüğünü bilecektir. Geçmişin topluca LFS'ye dönüştürülmesi ve sağlayıcıya özel kota/faturalandırma yönetimi v1.0'ın günlük LFS işlemleri kapsamına dahil değildir. Kabul ölçütü, sıradan repository işlemlerinin LFS içeriğini yanlışlıkla normal büyük blob'a dönüştürmemesi ve yarım aktarımın tam başarı gösterilmemesidir.

<a id="bolum-21"></a>

## 21. Teşhis motoru

Teşhis motoru hatayı yalnız stderr anahtar sözcüğüyle sınıflandırmayacaktır. Gerçek komut, exit code, süreç durumu, repository önkoşulları ve hedefli sorgu sonuçları birlikte kullanılacaktır. Her bulgu **gözlenen gerçek**, **olasılık**, **henüz bilinmeyen** ve **önerilen işlem** alanlarını ayıracaktır. Kesinlik sayısı üretmek yerine kanıtın kapsamı açıklanacaktır.

### 21.1. Kategoriler ve veri sözleşmesi

v1.0 kuralları; upstream eksikliği, divergent history, non-fast-forward, kimlik doğrulama, SSH agent/askpass farkı, proxy/TLS/ağ, hook/imza hatası, disk/izin sorunu, index/ref kilidi, devam eden operasyon, eksik/bozuk nesne ve yanlış repository bağlamını kapsayacaktır. Git executable, sürüm ve host bilgisi saklanacak; hassas environment veya bütün Git config dökümü toplanmayacaktır. Credential helper ve askpass farklılıkları değerleri açığa çıkarmadan raporlanacaktır. [Git credentials](https://git-scm.com/docs/gitcredentials)

Örnek sözleşme:

```json
{
  "code": "REF_OBJECT_UNAVAILABLE",
  "operationId": "op-example",
  "phase": "fetch",
  "facts": ["Git belirli bir ref için bad object bildirdi"],
  "hypotheses": ["Yerel ref erişilemeyen bir nesneyi gösteriyor olabilir"],
  "unknowns": ["Nesnenin başka kopyada bulunup bulunmadığı"],
  "suggestedAction": "inspect_exact_ref",
  "automaticMutation": false,
  "traceRedacted": true
}
```

Log maskeleme; URL kullanıcı bilgileri, token, authorization başlıkları ve hassas dosya yollarını kapsayacaktır. Dışa aktarımda kullanıcı hangi alanların paylaşılacağını görecektir. Hata tekrarlamak adına aynı yazma komutu otomatik çalıştırılmayacaktır. İzleme sorguları sınırlı süre ve çıktı bütçesiyle yürütülecektir.

### 21.2. CLI ile arayüz davranışının ayrılması

Geçmişte görülen anonimleştirilmiş örnekte terminalde push başarılıyken arayüz `git pull --tags origin main` sırasında `bad object refs/codex/.../base` bildirmiştir. Bu, mevcut bir arıza tespiti değildir; teşhis akışı için örnek senaryodur. Motor önce farklı operasyonların karşılaştırıldığını açıklayacaktır. Pull başarısızlığı doğrudan push başarısızlığı sayılmayacaktır.

Sonraki adımlar; executable/host/çalışma dizini karşılaştırması, tam ref incelemesi, işaret edilen nesnenin doğrulanması ve gerektiğinde bütünlük kontrolüdür. `git fsck --connectivity-only` bağlantısallık için kullanılabilir; bütün blob içerik bozulmalarını doğrulamaz. Shallow/partial clone bağlamı korunacaktır. [Git fsck](https://git-scm.com/docs/git-fsck)

Ref adındaki `codex` ifadesi silme gerekçesi değildir. Bütün namespace'i silen öneri üretilmeyecektir. Kilit bulunduğunda da önce süreç ve operasyon bağlamı araştırılacak; lock dosyası otomatik kaldırılmayacaktır. Kabul ölçütü, aynı belirtiyi veren farklı nedenlerin kanıtsız tek çözüme indirgenmemesi ve önerilen düzeltmenin değiştireceği nesneleri açıkça listelemesidir.

<a id="bolum-22"></a>

## 22. Kurtarma ve işlem sonuçlarının doğrulanması

Kurtarma merkezi genel bir “her şeyi geri al” düğmesi sunmayacaktır. Her operasyon, etkilediği ref, index, çalışma dosyası, remote veya dış hook sonucuna göre değerlendirilecektir. Kurtarma planı hedefi, korunacak içeriği, kullanılacak kaynağı ve geri getirilemeyecek kapsamı açıklayacaktır. Önizlemesi kabul edilen yedek oluşturulamazsa ilgili yıkıcı işlem başlatılmayacaktır.

### 22.1. Kurtarma kaynakları

| Kaynak | Kullanım | Sınır |
|---|---|---|
| Backup ref | Eski commit ucunu erişilebilir tutmak | Çalışma dosyalarını ve untracked içeriği saklamaz |
| Reflog | Yerel ref hareketinden önceki commit'i bulmak | Süresiz değildir; kayıt ve nesne mevcut olmalıdır |
| Stash | Seçilmiş yerel değişiklikleri taşımak | Kapsam dışı dosyaları ve alt repository'leri garanti etmez |
| Dosya yedeği | Seçili çalışma içeriklerini korumak | Kapsam, izinler, symlink ve geri yükleme yolu doğrulanmalıdır |
| Bundle | Seçilmiş ref'ler ve erişilebilir Git nesneleri | Çalışma ağacını veya LFS içeriklerini genel olarak paketlemez |

Reflog ve unreachable nesne incelemesi yerel kurtarma ihtimali sağlar; silinmiş her commit'in bulunacağı söylenmeyecektir. Mevcut nesne önce yeni kurtarma branch'i üzerinden açılacak; kullanıcının mevcut branch'i doğrudan üzerine taşınmayacaktır. [Git reflog](https://git-scm.com/docs/git-reflog), [Git bundle](https://git-scm.com/docs/git-bundle)

Reset ekranı soft/mixed/hard seçeneklerinin ref, index ve çalışma ağacı etkilerini ayrı gösterecektir. Discard ve clean dosya listesiyle önizlenecek; ignored/untracked kapsamı açıkça seçilecektir. Yedek dosyaları süreli saklama politikasına ve kullanıcı tarafından silmeye sahip olacaktır. `git gc`, prune, ref silme veya lock silme genel onarım kısayolu olmayacaktır. [Git reset](https://git-scm.com/docs/git-reset)

### 22.2. Sonuçların doğrulanması

Exit code tek başına yeterli olmayacaktır. Stage sonrası index, commit sonrası HEAD/ağaç, branch sonrası ref, merge/rebase sonrası operasyon durumu ve push sonrası hedef sonuçları yeniden değerlendirilecektir. Sonuç sınıfları `succeeded`, `failed`, `conflicted`, `cancelled`, `partially_completed` ve `outcome_unknown` olacaktır. İptal edilmesi, işlemin hiç değişiklik yapmadığı anlamına gelmeyecektir.

Push sırasında bağlantı koparsa sunucu değişikliği kabul etmiş olabilir. Yeniden göndermeden önce aynı hedef endpoint ve ref okunacak; gönderilmek istenen OID ile karşılaştırılacaktır. Hedef eşitse mevcut istenen durum doğrulanır; bu gözlem tek başına önceki isteğin tarihsel sonucunu kanıtlamaz. Hedef başka OID'ye ilerlemişse ilişki incelenir; yalnız farklı diye tekrar push yapılmaz. Remote okunamıyorsa sonuç belirsiz kalır, force veya otomatik retry uygulanmaz. [Git push](https://git-scm.com/docs/git-push)

Toplu işlerde tamamlanan repository'ler korunacak, kalanlar ayrı yeniden planlanacaktır. Kurtarma işleminden sonra da aynı doğrulama süreci işletilecektir. Kabul ölçütü; belirsiz veya kısmi sonucun başarıya dönüştürülmemesi, yeniden denemenin mükerrer yan etki üretmemesi ve kullanıcının hangi içeriğin gerçekten korunduğunu anlayabilmesidir.

<a id="bolum-23"></a>

## 23. Test stratejisi ve test matrisi

Bu bölümdeki çalışmalar, belge sürümü **1.0** kapsamında hedeflenen ürün sürümü **Git Orchestrator 1.0.0** için uygulanacak doğrulama planıdır. Herhangi bir testin bugün çalıştırıldığı veya uygulamanın tamamlandığı anlamına gelmez. Doğrulamanın temel sorusu, arayüzde bir düğmenin görünmesi değil, kullanıcının repository durumunun beklenen biçimde değişmesi ve beklenmeyen sonuçların doğru açıklanmasıdır.

### 23.1. Test katmanları ve gerçek repository kullanımı

Komut hazırlama, çıktı ayrıştırma, durum makinesi, redaksiyon ve grafik yerleşimi için hızlı birim testleri yazılacaktır. Bu testler sınır durumlarını sınar; üretim kodundaki dalları aynı mantıkla tekrar etmekten kaçınılır. Git davranışı için yalnızca taklit edilmiş komut çıktıları yeterli sayılmaz. Entegrasyon testleri, geçici dizinlerde oluşturulan gerçek repository'ler, bunlardan üretilen çalışma kopyaları ve yerel bare remote'lar üzerinde çalışacaktır. Her testin kendi verisi bulunacak; geliştiricinin günlük repository'leri, küresel Git ayarları ve kimlik bilgileri kullanılmayacaktır.

Fixture üreticisi; başlangıç commit'i olmayan repository, doğrusal geçmiş, çoklu merge, ayrışmış branch, detached HEAD, çakışmalı dosyalar ve linked worktree üretecektir. Beklenen commit ilişkileri fixture tanımından hesaplanır. Kimlikler ve tarih bilgileri sabitlenerek aralıklı başarısızlıklar azaltılır. Hata senaryoları için süreç kontrolü, geçici hook'lar, kontrollü remote davranışı ve bağlantı kesintisi kullanılır. Taklitler, işletim sisteminde güvenilir biçimde üretilemeyen süreç hataları gibi dar sınırlar için saklanır.

Extension Host entegrasyon testleri; komut kayıtlarını, aktif repository bağlamını, webview mesajlarını ve yeniden açılış davranışını doğrulayacaktır. VS Code'un resmi test yaklaşımı, testleri ayrı bir Extension Development Host içinde çalıştırır; masaüstü entegrasyonları için `@vscode/test-cli` ve `@vscode/test-electron` belgelenmiştir. Araç sürümleri uygulama deposunda sabitlenecektir. [Kaynak: Testing Extensions](https://code.visualstudio.com/api/working-with-extensions/testing-extension).

### 23.2. İşlevsel test matrisi

| Alan | Zorunlu senaryolar | Beklenen kanıt |
|---|---|---|
| Repository kimliği | İç içe repository, aynı kökün tekrar eklenmesi, linked worktree, aktif repository değişimi | Her işlem doğru çalışma ağacını ve ortak Git alanını hedefler. |
| Dosya yolları | Türkçe/Unicode adlar, boşluk, sekme, destekleyen sistemlerde satır sonu içeren adlar, `-` ile başlayan yollar | Yol bölünmez, seçenek olarak yorumlanmaz; doğru dosya işlenir. |
| Değişiklikler | Rename, binary, symlink, staged ve unstaged değişikliklerin birlikte bulunması, dosya silme | Durum, diff ve stage sonucu Git'in gerçek index ve çalışma ağacıyla uyuşur. |
| Hunk ve commit | Kısmi staging, satır sonu farklılıkları, aynı dosyada sonradan değişiklik, amend | Eklenti seçilmeyen içeriği stage etmez; eski diff reddedilir; hook sapmaları ayrıca doğrulanır. |
| Geçmiş | Çoklu parent, tag, dosya geçmişi, filtre, iki commit/branch karşılaştırması | Kenarlar, filtre kapsamı ve karşılaştırma yönü doğru gösterilir. |
| Uzak işlemler | Fetch, pull politikaları, upstream yokluğu, normal push, reddedilen push, toplu kısmi başarı | Her repository'nin gerçek sonucu ve henüz güncellenmemiş bilgisi ayrıştırılır. |
| Git iş akışları | Merge, conflict, guided/interactive rebase, cherry-pick, revert, stash | Continue/abort seçenekleri gerçek Git durumuna uyar; kesinti sonrası devam edilebilir. |
| Worktree ve submodule | Ortak ref değişikliği, worktree ekleme/kaldırma, kirli submodule, başlatılmamış submodule | Ortak kaynak çakışmaları yönetilir; alt repository değişikliği üst commit ile karıştırılmaz. |
| Shallow/partial clone | Geçmiş sınırı, erişilemeyen parent, henüz indirilmemiş blob | Eksik yerel veri doğrudan bozulma diye etiketlenmez; gerekli ağ erişimi görünürdür. |
| Git LFS | LFS aracı yokluğu, pointer dosyası, nesne indirme hatası, kimlik doğrulama hatası | Pointer gerçek dosya içeriği diye sunulmaz; başarısız LFS adımı gizlenmez. |
| Hook ve imza | Pre-commit reddi, commit-msg reddi, imza anahtarı bulunamaması, pinentry iptali | Commit oluşup oluşmadığı doğrulanır; hook veya imza kontrolü sessizce atlanmaz. |
| Rekabet ve kesinti | Harici Git işlemi, lock, iptal, Extension Host kapanması, push zaman aşımı | Yanlış başarı bildirimi ve otomatik tehlikeli tekrar oluşmaz. |
| Güven ve mesaj sınırı | Güvenilmeyen workspace'ten Command Palette/webview isteği, bozuk mesaj şeması, çalıştırılabilir commit/hata metni | Git süreci başlamaz; doğrulanmamış istek ve HTML çalışmaz. |
| Teşhis gizliliği | Tokenlı URL, auth başlığı, hassas yol ve helper çıktısı içeren başarısızlık | FR-24 çıktısında sırlar bulunmaz; önizleme ile dosya içeriği eşleşir. |
| Kurtarma | Yedek yazma hatası, seçili dosyayı ve index'i geri yükleme, reset/discard/clean iptali | Koruma başarısızsa mutasyon başlamaz; geri yükleme seçilmeyen içeriği değiştirmez. |
| Yerelleştirme | Türkçe/İngilizce ekranlar, eksik anahtar, uzun metin, işlem sonucu ve hata mesajları | Anlam korunur; anahtar adı sızmaz, düğme/alan metni kesilmez. |
| Hook kapsam sapması | Hook'un index veya mesaj değiştirmesi; birleşik commit/push | Gerçek commit gösterilir; farklı içerik incelenmeden push başlamaz. |
| Lease ve çoklu push hedefi | Arka plan fetch, eşzamanlı remote değişimi, aynı remote'da birden fazla push adresi | Sabit expectedOID korunur; her endpoint'in başarı/belirsizlik durumu ayrı tutulur. |
| Rebase helper yaşam döngüsü | Todo planı beklerken helper kapanması, boşluklu yol, ek Node kurulumu olmayan yerel/uzak host | Kontrollü çıkış ve gerçek Git durumu keşfi; çalışma zamanı varsayımı kaynaklı kilitlenme yoktur. |
| Bare repository | Geçmiş/ref/fetch, worktree gerektiren eylem çağrısı | Uygun işlemler gitDir bağlamında çalışır; stage/checkout başlamadan reddedilir. |

Dosya adı, symlink veya süreç sinyali senaryosu bir platformda temsil edilemiyorsa neden belirtilerek “uygulanamaz” işaretlenir; başarılı geçmiş gibi kaydedilmez. İşletim sistemi kısıtı, desteklenen başka bir platformdaki testi kaldırmak için gerekçe oluşturmaz.

Gereksinim, iş paketi ve doğrulama yolu eşleştirmeleri paketteki `docs/gereksinim-izlenebilirlik.csv` dosyasında tutulur. `docs/gelistirme-kontrol-listesi.md`, WP-01–12 için tamamlanacak çıktıları ve kapanış kapılarını içerir. Bir gereksinimin tamamlandı sayılması için ilgili satıra uygulama ve test kanıtı bağlanacaktır.

### 23.3. Özellikle engellenmesi gereken hatalar

Commit paneli A repository'sinde açılıp kullanıcı B'ye geçtiğinde hedefin değişmemesi doğrulanacaktır. Plan hazırlandıktan sonra HEAD, index veya upstream değişirse ilgili önkoşul kontrolü yeniden yapılacaktır. Harici Git işlemlerinin eklentinin kuyruğuna tabi olmadığı test tasarımına dahil edilecek; eklenti tüm sistemi kilitlediğini varsaymayacaktır.

Push sırasında bağlantının son yanıt gelmeden kopması, ayrı bir **sonucu henüz doğrulanamadı** senaryosudur. Test, remote ref'in gerçekte değişmiş olabileceğini kapsar. Kullanıcıya doğrulanmış başarısızlık gösterilmez ve push otomatik tekrarlanmaz. İptal de geri alma olarak değerlendirilmez: süreç sonlandıktan sonra repository tekrar okunur. Çökme sonrasında işlem günlüğü ile gerçek Git durumu uzlaştırılır; yarım kalmış rebase veya merge otomatik temizlenmez.

### 23.4. Ortam doğrulama matrisi

Aşağıdaki liste test hedefidir; bugün verilmiş destek beyanı değildir. Kesin işletim sistemi, mimari, Git ve VS Code sürümleri WP-01'de kayıt altına alınır. Asgari sürüm adayı ve yayın anındaki güncel kararlı sürüm birlikte denenir.

| Ortam | Özel doğrulama |
|---|---|
| Linux masaüstü | Dosya izinleri, symlink, SSH agent, süreç sonlandırma, Unicode ve satır sonlu yollar |
| Windows masaüstü / Git for Windows | Yol ayracı, CRLF, credential helper, süreç ağacı, büyük/küçük harf davranışı |
| macOS masaüstü | Intel/Apple Silicon için ilan edilen paketler, dosya sistemi davranışı, agent ve imza akışı |
| WSL2 | Git ve repository'nin WSL ortamında seçilmesi; Windows yolu/kimliği ile karışmaması |
| Remote SSH / Linux | Uzak Extension Host'ta Git çalıştırma, bağlantı kopması ve yeniden bağlanma |
| Dev Container / Linux | Konteyner Git'i, mount yolları, auth aktarımı, yeniden oluşturma sonrası durum |

Yalnızca tarayıcı içeren ve Git süreci çalıştırabilecek bir extension host sağlamayan ortamlar, masaüstü desteğine dayanılarak desteklenmiş sayılmaz. Diğer uzak ortamlar ancak aynı test sözleşmelerini sağladıkları gösterilirse matrise alınır. Platforma özgü atlanan testlerin gerekçesi yayın kanıtında görünür kalır.

<a id="bolum-24"></a>

## 24. Performans ve erişilebilirlik

### 24.1. Ölçüm koşulları ve başlangıç bütçeleri

Performans hedefleri ilk teknik doğrulamada ölçülüp kayıt altına alınacaktır. Başlangıç referansı; SSD kullanan, en az dört işlemci çekirdeği ve 16 GB belleği olan masaüstü test ortamıdır. İşletim sistemi, Git/VS Code sürümleri, dosya sayısı, commit sayısı, cache durumu ve ölçüm tekrarları raporda bulunacaktır. Uzak bağlantının gecikmesi ve Git'in yürütme süresi, arayüzün işlem süresinden ayrı ölçülür.

| Ölçüm | İlk mühendislik hedefi | Ölçüm sınırı |
|---|---|---|
| Yerel etkileşim geri bildirimi | p95 altında 100 ms | Git işleminin tamamlanması değil, komutun alındığının görünmesi |
| Sıcak cache ile ilk geçmiş sayfası | İlk 200 commit için p95 altında 2 saniye | 100.000 commit içeren tanımlı fixture |
| Repo değiştirme | Cache bulunan görünümde p95 altında 300 ms | Arka plan yenilemesi ayrıca gösterilir |
| Uzun liste kullanımı | Görünen satırlara bağlı render maliyeti | Tüm geçmişi DOM'a veya belleğe yüklemek kabul edilmez |
| Boşta çalışma | Sürekli tarama kaynaklı yük olmaması | Değişiklik yokken tekrarlanan ağır Git sorguları engellenir |

Bu değerler ölçülmüş ürün sonuçları değildir. İlk ölçüm sonrasında hedef değişikliği gerekiyorsa gerekçe ve yeni bütçe karar kaydına yazılır. Grafik çizimi, parse süresi, IPC boyutu, süreç sayısı ve bellek ayrı izlenir. On repository ile normal çalışma; daha büyük repository koleksiyonuyla ise kaynak sınırları test edilir. Ağır geçmiş ve diff sorguları iptal edilebilir olmalı, aktif görünümün sorguları öne alınmalıdır.

### 24.2. Erişilebilirlik davranışı

Tüm temel akışlar klavyeyle tamamlanacaktır. Odak sırası, açılan ayrıntı panelinden dönüş ve dialog kapandıktan sonraki odak açıkça tanımlanır. Repo/branch kimliği ekran okuyucuya okunabilir adlarla sunulur. Commit grafiğinin çizgilerine ek olarak erişilebilir commit listesi, parent ilişkileri ve branch etiketleri bulunur; yalnızca fareyle düğüm seçimi yeterli değildir.

Koyu, açık ve yüksek kontrast temaları; büyütülmüş metin; dar panel; ekran okuyucu ve azaltılmış hareket tercihi doğrulanır. Renk, başarı veya çakışmanın tek göstergesi olmayacaktır. İşlem ilerlemesi ekran okuyucuyu sürekli mesajla doldurmayacak, anlamlı durum geçişleri duyurulacaktır. Webview'in sunduğu ekran okuyucu ve azaltılmış hareket sınıfları desteklenir. [Kaynak: Webview Accessibility](https://code.visualstudio.com/api/extension-guides/webview#accessibility).

<a id="bolum-25"></a>

## 25. İş paketleri ve tam geliştirme yol haritası

Yol haritasındaki aşamalar, ürün özelliklerini sonraki sürümlere erteleyen sürüm dilimleri değildir. **Bütün iş paketleri, tanımlanan tam kararlı 1.0.0 sürümünün tamamlanmasına hizmet eder.** Ara sürümler ekip içi doğrulama ve sınırlı önizleme amacı taşır. Çoklu repo, gelişmiş grafik, interactive rebase, worktree, temel submodule ve LFS davranışı ile teşhis/kurtarma kapsamı kararlı sürüm öncesinde tamamlanacaktır.

| İş paketi | Bağımlılık | Çıktı | Çıkış ölçütü |
|---|---|---|---|
| **WP-01 — Teknik doğrulama ve sözleşmeler** | Yok | Platform denemeleri, minimum sürüm adayları, işlem/durum sözleşmeleri, destek matrisi | Git ortamı, auth, remote host, graph ve interactive rebase riskleri çalışır prototiplerle değerlendirilir. |
| **WP-02 — Repo kimliği ve keşif** | WP-01 | Workspace keşfi, gruplar, worktree/common-dir kimliği, izleyiciler | Aynı kaynak tekrarlanmaz; nested repo ve worktree hedefleri karışmaz. |
| **WP-03 — Git yürütme ve işlem altyapısı** | WP-01, WP-02 | Kuyruk, önkoşullar, iptal, çıktı akışı, auth bağlantısı, işlem günlüğü | Gerçek Git süreçleri doğru hedefte çalışır; kilit, kesinti ve belirsiz sonuçlar modellenir. |
| **WP-04 — Changes ve commit** | WP-03 | Dosya/hunk staging, diff, commit, amend, hook/imza görünürlüğü | Index ve çalışma ağacı korunur; güncelliğini yitirmiş hunk reddedilir. |
| **WP-05 — Geçmiş ve grafik** | WP-02, WP-03 | Sayfalı DAG, filtreler, arama, karşılaştırma, dosya geçmişi | Merge ilişkileri ve geçmiş sınırları doğrudur; büyük fixture bütçeleri sağlanır. |
| **WP-06 — Branch, remote ve toplu işlemler** | WP-03, WP-04 | Branch/tag/remote yönetimi, fetch/pull/push, batch planı ve sonuçları | Upstream ve hedefler açıktır; kısmi başarı ve push belirsizliği doğru raporlanır. |
| **WP-07 — Günlük gelişmiş Git akışları** | WP-03, WP-04, WP-06 | Merge/conflict, cherry-pick, revert, stash | Continue/abort ve kesinti sonrası algılama gerçek Git durumuyla uyumludur. |
| **WP-08 — Guided ve interactive rebase** | WP-05, WP-07 | Plan editörü, reorder/reword/squash/fixup/drop, uygulama önizlemesi | Plan doğrulanır; conflict ve edit durakları yönetilir; destek sınırları açık görünür. |
| **WP-09 — Worktree, submodule ve LFS** | WP-02, WP-03, WP-06 | Worktree yönetimi, temel submodule işlemleri, LFS durum/hata işleme | Ortak ref ve alt repo etkileri doğrudur; eksik araç/veri durumları anlaşılırdır. |
| **WP-10 — Teşhis ve kurtarma** | WP-03; WP-04–09 ile birlikte ilerler | Kanıt modeli, tanı kuralları, rapor dışa aktarma, kontrollü recovery akışları | Öneriler kanıt ve etki gösterir; desteklenmeyen geri alma garantisi verilmez. |
| **WP-11 — Bütünleşik kalite** | WP-04–10 | Tam fonksiyonel matris, Türkçe/İngilizce, erişilebilirlik, performans, platform sonuçları | Otomatik testler geçer; veri kaybı/yanlış hedef/temel işlev engelleri kapanır. |
| **WP-12 — Kararlı paket ve yayın hazırlığı** | WP-11 | Doğrulanmış VSIX, kurulum belgeleri, değişiklik günlüğü, yayın işlemi planı | Paket temiz kurulum ve yükseltme testini geçer; yayın kimliği ve lisans kesinleşir. |

Tek geliştiriciyle çalışıldığında bağımlılıklar korunarak dikey iş akışları tamamlanır; test ve dokümantasyon son haftaya bırakılmaz. İki geliştiriciyle çekirdek/Git süreçleri ve arayüz/grafik işleri paralel yürütülebilir. WP-02 ve WP-03 sözleşmeleri sabitlenmeden aynı durum modelinin iki ayrı uygulaması geliştirilmez. Ürün kararlarını verecek bir sorumlu, uygulamayı doğrulayacak kullanıcı ve yayın yetkilisi ayrıca belirlenir; bunların farklı kişiler olması zorunlu değildir.

Kesin takvim, WP-01 tamamlanmadan verilmez. Önce graph yerleşimi, interactive rebase, uzak auth ve platform iptali için örnek uygulamalarla belirsizlik azaltılır; ardından her pakete tahmini efor ve kapasite atanır. Tahmin değiştiğinde özellik sessizce kapsam dışına çıkarılmaz: açık iş, gerekçe ve bağımlı paketler güncellenir. Her paketin kapanışı; uygulanmış davranış, anlamlı test, kullanıcı açıklaması ve ilgili karar kaydı gerektirir.

<a id="bolum-26"></a>

## 26. Paketleme ve dağıtım

### 26.1. Dağıtılabilir içerik

Ürün paketi; derlenmiş extension host kodu, yerel webview varlıkları, komut/ayar bildirimleri, PNG Marketplace ikonu, gerekli çalışma bağımlılıkları ve kullanıcı belgelerinden oluşacaktır. Geliştirme fixture'ları, test repository'leri, erişim bilgileri ve kullanıcı raporları VSIX'e alınmaz. Paket içeriği açık dosya kurallarıyla sınırlandırılır ve oluşturulan arşiv ayrıca incelenir. Native bağımlılık kullanılması gerekirse platform paketleri ve bunların test matrisi yeniden değerlendirilir.

Interactive rebase ve mesaj düzenleme yardımcıları, doğrulanmış runtime/launcher adaptörleriyle VSIX'e dahil edilir. İlgili hostta yürütülebilirlik, platform dosya izinleri, boşluklu kurulum yolları ve ayrı Node kurulumu gerektirmeyen başlatma akışı temiz kurulumda doğrulanır. Bu yardımcılar webview içinden doğrudan çalıştırılmaz; oturum ve hedef dosya denetimi hostta yapılır.

Manifest içinde ürün sürümü `1.0.0` hedeflenir; `engines.vscode` minimum doğrulanmış API sürümüne göre belirlenir. Publisher kimliği ve lisans kullanıcı/ürün sahibi tarafından kesinleştirilmeden gerçek değer varsayılmaz. Extension kimliği, ayar anahtarları ve komut adları yayın öncesinde sabitlenir. [Kaynak: Extension Manifest](https://code.visualstudio.com/api/references/extension-manifest).

### 26.2. VSIX doğrulama yolu

Kilitlenmiş bağımlılıklardan temiz derleme yapılır; testler çalıştırılır; `vsce package` ile VSIX hazırlanır. Paket, geliştirme checkout'undan bağımsız temiz bir VS Code profilinde `code --install-extension <paket.vsix>` veya **Install from VSIX** üzerinden kurulur. Bu yol Marketplace'e yayınlamadan test ve özel dağıtım sağlar. Marketplace ikonunda SVG kullanılmaz; PNG hazırlanır. [Kaynak: Publishing Extensions](https://code.visualstudio.com/api/working-with-extensions/publishing-extension).

Ekip prosedüründe kaynak commit, araç sürümleri, paket özeti ve doğrulama sonucu aynı yayın kaydında tutulur. Test edilen VSIX ile dağıtılan VSIX aynı artifact olmalıdır; yayın sırasında farklı bağımlılıklar indirip yeniden üretmekten kaçınılır. Kurulum, yeniden yükleme, kaldırma, önceki önizlemeden yükseltme ve ayar migrasyonu doğrulanır. Paket dosyasının bulunması, bu rapordaki ürünün geliştirilmiş olduğu anlamına gelmez; burada tarif edilen gelecekteki yayın çıktısıdır.

### 26.3. Marketplace yayın yolu

Resmi doküman, GitHub Actions için Trusted Publishing/OIDC ve Azure Pipelines için federated identity seçeneklerini açıklamaktadır; global Azure DevOps PAT'lerinin 1 Aralık 2026'da emekliye ayrıldığı belirtilmektedir. Yayın otomasyonu güncel federasyon akışına göre hazırlanmalı, eski global PAT tarifine dayandırılmamalıdır. [Kaynak: Secure automated publishing](https://code.visualstudio.com/api/working-with-extensions/publishing-extension#secure-automated-publishing-to-visual-studio-marketplace).

Önce publisher hesabının sahibi ve izinleri kesinleştirilir; ardından repository, workflow ve hedef yayın ortamı eşleştirilir. README'deki özellikler doğrulanmış 1.0.0 kapsamıyla karşılaştırılır; ekran görüntüleri, kurulum koşulları ve sınırlamalar tamamlanır. Yayın adımı, ürün sahibinin yetkilendirdiği somut paket için çalıştırılır. Bu belge hesap seçmez, yayın işlemi yapmaz veya bir lisansı kendiliğinden kabul etmez.

<a id="bolum-27"></a>

## 27. Kararlı sürüm kabul ölçütleri

**1.0.0 etiketi, temel özelliklerin bir kısmının çalışmasıyla verilemez.** Aşağıdaki kapılar birlikte geçilmelidir:

1. Çoklu repo, graph/filtre/karşılaştırma/dosya geçmişi, staging/hunk/commit/amend, uzak işlemler ve toplu sonuçlar, branch/remote/tag yönetimi kullanılabilir durumdadır.
2. Merge/conflict, guided ve interactive rebase, cherry-pick/revert/stash, worktree yönetimi, temel submodule ve LFS davranışı tamamlanmıştır.
3. Teşhis, redakte edilmiş rapor, işlem günlüğü ve tanımlı kurtarma yolları gerçek başarısızlık senaryolarında doğrulanmıştır.
4. Zorunlu otomatik işlevsel ve entegrasyon testleri geçmektedir. Açık **P0** veri kaybı/yanlış hedef/gizli bilgi ifşası veya **P1** temel iş akışı engeli bulunmamaktadır.
5. Desteklenen platform ve ortamların tamamı için kanıt vardır. Minimum ve güncel desteklenen VS Code/Git kombinasyonları kayıtlıdır; denenmeyen ortam destekleniyor diye sunulmaz.
6. Türkçe/İngilizce metinler, temalar, klavye kullanımı, ekran okuyucu akışları ve performans bütçeleri doğrulanmıştır. Grafik dışında erişilebilir geçmiş görünümü vardır.
7. Temiz kurulum ve yükseltme başarılıdır; bilinen sınırlamalar, ayarlar, sorun giderme ve sürüm değişiklikleri belgelenmiştir.
8. Publisher, lisans ve paket içeriği kesinleşmiştir; dağıtılacak dosya test edilen dosyayla eşleşmektedir.

Kabul kaydı her ölçüte karşı test sonucu veya inceleme kanıtı bağlar. Geçmeyen bir kapı, açıklaması olmayan istisnayla kapatılamaz. Kısıtlı önizleme yayımlanabilir; ancak eksik çekirdek özellikleri bulunan paket kararlı 1.0.0 olarak adlandırılmaz. Bu sınıflandırma kullanıcıya verilen ürün kapsamını korur.

<a id="bolum-28"></a>

## 28. Riskler ve karar kaydı

| Risk | Etki | Planlanan karşılık |
|---|---|---|
| Yanlış repo veya eski arayüz durumu | Yanlış commit/push veya veri kaybı | Değişmez hedef kimliği, önkoşul kontrolü, işlem öncesi güncelleme |
| Harici Git ve shared worktree | Yarış ve ref/index çakışması | Ortak kaynak modeli, Git kilitlerine saygı, durumun yeniden okunması |
| Grafik ve filtre karmaşıklığı | Yanlış geçmiş anlatımı veya yavaşlık | Sabit fixture'lar, büyük DAG testi, sayfalama, görünür sınırlar |
| Rebase/kurtarma beklentisi | Geçmişin yanlış yeniden yazılması | Etki önizlemesi, devam/abort modeli, geri alma sınırlarının açıklanması |
| Auth/hook/LFS farklılıkları | Komutun başarısız olup başarılı görünmesi | Alt adımların kaydı, gerçek ref doğrulaması, hata kanıtı |
| VS Code/Git sürüm değişimi | Uyumluluk kırılması | Adapter sınırları, sürüm matrisi, yükseltme testleri |
| Aşırı kapsam ve takvim baskısı | Çekirdek özelliklerin sessizce ertelenmesi | WP bağımlılıkları, açık kapsam kaydı, kararlı sürüm kapıları |

Mimari kararlar kısa ADR kayıtlarıyla tutulacaktır: problem, seçenekler, seçimin nedeni, sonuçları ve yeniden değerlendirme koşulu. İlk kayıtlar Git yürütme yaklaşımı, ortak repository kimliği, graph renderer, webview durum yönetimi, interactive rebase sınırları, minimum sürümler ve veri saklama politikasını kapsamalıdır. Kararların “kalıcı” olması beklenmez; değişiklik etkisi izlenebilir olmalıdır.

Yayın öncesi açık konular; publisher kimliği, lisans, minimum sürümler, referans performans makineleri ve desteklenen ortam listesidir. Bunlar rapor tarafından kullanıcı adına seçilmez. Marka varlıklarının kullanım kuralları ve üçüncü taraf bağımlılık bildirimleri de paket hazırlanırken kontrol edilir. Buradaki gereklilik teknik yayın hazırlığıdır; doğrulanmamış tescil veya lisans uygunluğu garantisi verilmez.

<a id="bolum-29"></a>

## 29. Bakım ve sonraki geliştirmeler

Kararlı sürümden sonra bakım; veri doğruluğu, Git/VS Code uyumluluğu ve kullanıcıların tamamlayamadığı iş akışlarına öncelik verecektir. Sorun kaydı, izin verilen redakte edilmiş teşhis raporunu ve yeniden üretim adımlarını istemeli; kullanıcıdan tüm repository veya kimlik bilgileri talep edilmemelidir. Doğrulanan her kritik hata için gerçek durumu yeniden üreten regresyon testi eklenir. Yeni testler yalnızca uygulamanın mevcut yapısını tekrar doğrulamak amacıyla çoğaltılmaz.

Ayar ve işlem günlüğü şemaları sürümlenir. Eklenti yükseltmesi Git geçmişini değiştirmez; yalnızca kendi verisine ilişkin migrasyonlar uygular. Log saklama sınırı ve kullanıcı tarafından temizleme yolu bulunur. Bozuk bir güncelleme için önceki VSIX'e dönüş yönergesi hazırlanır; eski sürüme dönüşün kullanıcı Git işlemlerini geri almadığı açıklanır.

Provider odaklı PR incelemeleri, AI yardımı, bulut senkronizasyonu ve takım servisleri ileride değerlendirilebilecek **isteğe bağlı genişletmelerdir**. Bunlar 1.0.0'ın yerel Git yönetimi için zorunlu bağımlılık yapılmayacaktır. Sonraki geliştirmeler, kararlı sürüm kapsamında zaten vaat edilen interactive rebase, worktree, submodule/LFS veya teşhis özelliklerini ertelemenin gerekçesi değildir. Her yeni özellik mevcut hedef kimliği, işlem kaydı, erişilebilirlik ve kurtarma sözleşmelerini koruyarak eklenmelidir.

<a id="bolum-30"></a>

## 30. Teknik referanslar ve paket rehberi

Bu rapor ürün kararlarını resmî API ve Git davranışlarıyla ilişkilendirir. Referanslar ilgili paragrafta da bağlantı olarak verilmiştir. Sürüme bağlı paketleme ve yayın gereksinimleri gerçek yayın tarihinde yeniden kontrol edilir.

### VS Code ve eklenti geliştirme

- [VS Code Source Control](https://code.visualstudio.com/docs/sourcecontrol/overview)
- [History](https://code.visualstudio.com/docs/sourcecontrol/history)
- [Publishing Extensions](https://code.visualstudio.com/api/working-with-extensions/publishing-extension)
- [Extension Manifest](https://code.visualstudio.com/api/references/extension-manifest)
- [Tree View API](https://code.visualstudio.com/api/extension-guides/tree-view)
- [Webview API](https://code.visualstudio.com/api/extension-guides/webview)
- [Built-in Commands](https://code.visualstudio.com/api/references/commands)
- [Repositories and remotes](https://code.visualstudio.com/docs/sourcecontrol/repos-remotes)
- [Proposed API](https://code.visualstudio.com/api/advanced-topics/using-proposed-api)
- [Git extension API](https://github.com/microsoft/vscode/blob/main/extensions/git/README.md)
- [resmî declaration dosyasında](https://github.com/microsoft/vscode/blob/main/extensions/git/src/api/git.d.ts)
- [Workspace Trust rehberi](https://code.visualstudio.com/api/extension-guides/workspace-trust)
- [Remote Extensions rehberi](https://code.visualstudio.com/api/advanced-topics/remote-extensions)
- [Web Extensions](https://code.visualstudio.com/api/extension-guides/web-extensions)
- [VS Code SecretStorage](https://code.visualstudio.com/api/references/vscode-api#SecretStorage)
- [VS Code conflict çözümü](https://code.visualstudio.com/docs/sourcecontrol/merge-conflicts)
- [Testing Extensions](https://code.visualstudio.com/api/working-with-extensions/testing-extension)

### Git ve Git LFS

- [rev-parse](https://git-scm.com/docs/git-rev-parse)
- [worktree](https://git-scm.com/docs/git-worktree)
- [Git genel seçeneklerinde](https://git-scm.com/docs/git)
- [git-status](https://git-scm.com/docs/git-status)
- [git-add](https://git-scm.com/docs/git-add)
- [git-diff](https://git-scm.com/docs/git-diff)
- [git-fetch](https://git-scm.com/docs/git-fetch)
- [partial clone tasarımı](https://git-scm.com/docs/partial-clone)
- [gitcredentials](https://git-scm.com/docs/gitcredentials)
- [Git commit](https://git-scm.com/docs/git-commit)
- [Git apply](https://git-scm.com/docs/git-apply)
- [Git hooks](https://git-scm.com/docs/githooks)
- [Git log](https://git-scm.com/docs/git-log)
- [Git branch](https://git-scm.com/docs/git-branch)
- [Git pull](https://git-scm.com/docs/git-pull)
- [Git push](https://git-scm.com/docs/git-push)
- [Git merge](https://git-scm.com/docs/git-merge)
- [Git rebase](https://git-scm.com/docs/git-rebase)
- [Git cherry-pick](https://git-scm.com/docs/git-cherry-pick)
- [Git revert](https://git-scm.com/docs/git-revert)
- [Git stash](https://git-scm.com/docs/git-stash)
- [Git submodule](https://git-scm.com/docs/git-submodule)
- [Git LFS](https://git-lfs.com/)
- [Git fsck](https://git-scm.com/docs/git-fsck)
- [Git reflog](https://git-scm.com/docs/git-reflog)
- [Git bundle](https://git-scm.com/docs/git-bundle)
- [Git reset](https://git-scm.com/docs/git-reset)

### Node.js süreç yönetimi

- [Node.js child_process](https://nodejs.org/api/child_process.html)

### Paket içindeki tamamlayıcı dosyalar

- `README.md`: dosya rehberi ve raporun kullanım sırası.
- `branding/`: özgün üç SVG, PNG çıktıları, görsel önizlemeler ve marka kullanım kılavuzu.
- `docs/gelistirme-kontrol-listesi.md`: WP-01–12 için işaretlenebilir uygulama kapıları.
- `docs/gereksinim-izlenebilirlik.csv`: 27 işlevsel ve 8 işlevsel olmayan gereksinimin iş paketi ve doğrulama eşleştirmesi.
- `docs/diyagramlar/`: mimarinin SVG, PNG ve Mermaid kaynakları.
- `MANIFEST.sha256`: arşiv içindeki dosyaların bütünlük özetleri.

Bu pakette geliştirme planı, marka varlıkları ve rapor çıktıları vardır. Çalıştırılabilir eklenti kaynak kodu veya VSIX teslimi bu belgenin hazırlanmasıyla tamamlanmış sayılmaz; bunlar tanımlı iş paketlerinin gelecekte üreteceği çıktılardır.
