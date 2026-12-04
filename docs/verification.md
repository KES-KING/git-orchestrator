# Git Orchestrator doğrulama ve kabul kaydı

## 0.16.0 grafik yenileme ve işlem göstergeleri

| Kullanıcı işlemi | Doğrulama |
| --- | --- |
| Grafiği yenileme | Terminalde oluşturulan commit, düğmeyi klavyeyle etkinleştirince seçili dalın filtreli listesinde göründü. Günlük takvimin toplamı Git ile eşleşti ve taslak korundu. [Kurulu VS Code testi](../scripts/desktop-test.mjs) |
| Commit ve push | Test deposunun Git kancaları commit ve push’u bekletirken düğmelerin meşgul durumu görüldü. İlk push reddedildiğinde aynı iki commit gönderilmeyi bekliyordu. Tekrar gönderimden sonra uzak uç yerel HEAD ile eşleşti. [Git kancalarıyla arayüz testi](../scripts/desktop-test.mjs) |
| Azaltılmış hareket | Yenileme hem işletim sisteminin hareket tercihiyle hem de VS Code’un hareketi azaltma ayarıyla denendi. Düğme, takvim yanıtı gelene kadar meşgul kaldı. [Tarayıcı testi](../scripts/ui-test.mjs) |

## 0.15.0 dal ve depo yönetimi

| Kullanıcı işlemi | Doğrulama |
| --- | --- |
| Dal geçmişini değiştirme | Ayrı commit’leri bulunan iki dal arasında geçişte liste ve takvim seçilen ucu izledi. Tüm dallar görünümü iki geçmişi birlikte gösterdi. Dal kapsamı gün ve sayfa filtreleriyle, detached HEAD ile ve ilk commit’i bekleyen bir dalda denetlendi. [Geçmiş testleri](../tests/workbench.test.ts) |
| Dal oluşturma ve silme | Hazırlanmış ve hazırlanmamış dosyalar yeni dala taşındı. Kurulu panelde silme iptal edildiğinde dal aynı commit’te kaldı. Birleştirilmemiş dalın silinmesi onaylandığında kurtarma referansı eski ucu gösterdi. Başka bir çalışma kopyasında açık olan dal ve onaydan sonra ucu değişen dal korundu. [Git testleri](../tests/sidebar-actions.test.ts) · [VS Code testi](../scripts/desktop-test.mjs) |
| Depoyu listeden kaldırma | Çalışma alanındaki depo listeden kaldırıldıktan sonra yeni VS Code oturumunda gizli kaldı. Aynı klasör **Depo ekle** ile yeniden seçildi ve diğer deponun commit mesajı taslağı korundu. Çalışma alanı dışından elle eklenen ikinci bir depo da kaldırıldı. Git dizini ve commit edilmemiş dosya içeriği diskte doğrulandı. [Kurulu eklenti testi](../scripts/desktop-test.mjs) |

## 0.14.0 Changes akışı

| Kullanıcı işlemi | Doğrulama |
| --- | --- |
| Toplu ve seçili dosyalar | Geçici Git deposunda 514 değişiklik tek işlemde hazırlandı. Yok sayılan dosya dışarıda kaldı. Başka bir depodaki çözülmemiş merge kayıtları toplu hazırlama sırasında korundu. [Git testleri](../tests/change-list.test.ts) |
| Silinen dosyayı geri getirme | İkili dosyanın hazırlanmış içeriği silindikten sonra index’ten döndü. Hazırlanan silme HEAD’den geri alındı. Yeniden oluşturulan dosyanın içeriği ve diğer dosyaların index kayıtları korundu. [Git testleri](../tests/change-list.test.ts) |
| Kurulu panel ve gönderim | VS Code 1.96.0 ve 1.144.1’de Ctrl/Shift seçimi, seçilenleri hazırlıktan çıkarma ve silme işlemini geri alma çalıştı. Kısmi commit sonrası Commit düğmesi kaldı. İkinci commit’ten sonra **Push (2)** ile gönderildi ve yerel takip dalı gerçek uzak dal ucuyla eşleşti. [Masaüstü denemesi](../scripts/desktop-test.mjs) |

## 0.13.0 çalışma alanı ve GitHub dağıtımı

| Kullanıcı akışı | Doğrulama |
| --- | --- |
| Takvim ve eşitleme | 211 commit aynı yazar gününe yerleştirildi. 200 ve 11 satırlık iki sayfa Git’in topolojik sırasıyla eşleşti. Ayrışan iki dalda gelen ve giden listeleri zıt yönleri gösterdi. Kurulu VS Code 1.96.0 ve 1.144.1’de gün seçimi, filtreyi kaldırma ve iki yöndeki sayaçlar sınandı. [Git testleri](../tests/workbench.test.ts) · [Kurulu panel](../scripts/ui-test.mjs) |
| Karşılaştırma ve iş kaydı | Birbirinin doğrudan ebeveyni olmayan iki commit, yeniden adlandırılan metin dosyası ve ikili dosya ile sınandı. Sağ tık ve Shift+F10 ile açılan karşılaştırma gerçek VSIX’te çalıştı. İki deponun farklı dalları tek işe kaydedildi ve iş satırında gezinirken açık dal Git ile kontrol edildi. [Git ve worktree testleri](../tests/workbench.test.ts) |
| Pull request | GitHub’ın herkese açık API’sinde aynı depodan açılan ve bir fork’tan gelen PR eşleştirildi. Bir kontrolü başarısız olan PR, kısmi erişim ve eski tip commit durumları kontrollü yanıtlarla sınandı. [PR testleri](../tests/workbench.test.ts) |
| Paket doğrulama ve yükseltme | Özet, uzunluk, paket kimliği ve sürüm uyuşmazlıkları test edildi. Ayrı VS Code profilinde eski sürüm numarasıyla paketlenmiş güncelleyici, aday VSIX’i VS Code’un kurucusuna verdi. Pencere yeniden açıldığında hedef eklenti etkinleşti. Canlı GitHub Releases yükseltmesi aynı betiği parametresiz çalıştırarak doğrulanabilir. [Paket testleri](../tests/releases.test.ts) · [Yükseltme denemesi](../scripts/test-github-update.mjs) |

Her GitHub sürümünün doğrulama çalışması sürüm notlarında yer alır. VSIX’in SHA-256 özeti ve kaynak commit’i aynı sürümde indirilebilir. [GitHub sürümleri](https://github.com/KES-KING/git-orchestrator/releases)

## 0.12.0 günlük commit takvimi

Linux’ta Git 2.43.0 ve 2.56.1 ile 53 test geçti. Günlük sayımlar ortak ataları olan dalları, merge’leri, etiketleri, uzak takip dallarını, detached HEAD’i ve farklı saat dilimlerinde yazılmış commit’leri kapsıyor. Sığ bir klon derinleştirildiğinde aynı dal ucuyla takvimin başlangıcının geriye gittiği doğrulandı. [Git geçmişi testleri](../tests/activity.test.ts)

| Kontrol | Sonuç |
| --- | --- |
| Tarih aralığı ve gezinme | Tarayıcıda 1, 7, 30, 365 ve 3.650 günlük geçmişler sınandı. Boş bir günün sayısı, depo değişiminde geciken yanıt ve klavyeyle ilk ve son güne erişim doğrulandı. Kurulu VSIX’te 633 commit’lik örnek deponun 365 günlük aralığı geniş panelde ve 340 pikselde kontrol edildi. [Takvim görüntüsü](images/commit-calendar.png) · [Arayüz testleri](../scripts/ui-test.mjs) |
| VS Code ve uzak depolar | VS Code 1.96.0 ve 1.144.1’de kurulu panelin toplamı ve günlük sayısı aynı deponun Git çıktısıyla eşleşti. Remote SSH ve Dev Containers oturumlarında toplam ayrıca uzak Git sürecinden doğrulandı. Gerçek 0.11.0 paketinden 0.12.0’a yükseltmede seçili depo ve commit taslağı korundu. [Masaüstü testi](../scripts/ui-test.mjs) · [Uzak oturum testi](../scripts/remote-test.mjs) |
| Büyük geçmiş | Yerel Linux hostunda 100.000 commit’in günlük toplamları ilk okumada 618 ms’de hesaplandı. Aynı geçmişin ikinci okuması önbellekten döndü. [Ölçüm betiği](../scripts/benchmark.ts) |

## 0.11.0 kenar çubuğu

3 Aralık 2026’da Linux üzerinde VS Code 1.96.0 ve 1.144.1 için ayrı profillere VSIX kuruldu. Çekirdek testlerde 51 test geçti. Kurulan paketten ve geçici depolardan alınan sonuçlar aşağıdadır. GitHub Actions her commit için aynı paketi altı işletim sistemi ve VS Code sürümü birleşiminde yeniden sınar. [Platform sonuçları ve indirilebilir paket](https://github.com/KES-KING/git-orchestrator/actions/workflows/verify.yml?query=branch%3Amain)

| İşlev | Doğrulanan davranış |
| --- | --- |
| Dal geçişi ve grafik | Yerel dal değişimi ve uzak daldan takip dalı oluşturma gerçek Git depolarında çalıştı. Ayrı bir dosyadaki yerel değişiklik korundu, çakışan dosyada plan durdu. Kurulu eklentide dal değiştikten sonra diğer daldaki commit grafikte kaldı. [Git testleri](../tests/sidebar-actions.test.ts) · [Masaüstü akışı](../scripts/desktop-test.mjs) |
| Depo ayrıntıları | GitHub API’sinden `KES-KING` için kullanıcı, `microsoft` için organizasyon türü ve her ikisinin oluşturulma ve son push tarihleri okundu. Gerçek proje klonunda kurulu eklenti `KES-KING` ve kullanıcı türünü gösterdi. Yerel, boş ve çevrimdışı depoların tarih ve kimlik davranışı denetlendi. [Depo testleri](../tests/sidebar-actions.test.ts) |
| Commit mesajı ve gönderim | Model girdisi ve index değişimi denetiminde test sağlayıcısı kullanıldı. Kurulu eklentide model kapalıyken düzenlenebilir yerel öneri üretildi. Toolbar üzerinden gerçek bir yerel bare remote’a fetch, pull, push ve lease’li güncelleme uygulandı. Uzak ref beklenmedik şekilde ilerlediğinde gönderim reddedildi. Kimlik doğrulamalı canlı Copilot oturumu bu denemeye dahil edilmedi. [Masaüstü akışı](../scripts/desktop-test.mjs) · [Hedef ve index testleri](../tests/sidebar-actions.test.ts) |
| Dosya simgeleri | Açık listede Seti’nin TypeScript ve JSON glifleri farklıydı ve font yüklendi. Minimal seçildiğinde SVG’ler, destekleyen masaüstü sürümünde VS Code Modern seçildiğinde maskeler, None seçildiğinde simgesiz satırlar görüldü. Remote SSH ve Dev Containers oturumlarında da Seti fontu yüklendi. Aynı oturumlarda stage, unstage, rebase ve yeniden bağlantı geçti. [Masaüstü](../scripts/desktop-test.mjs) · [Uzak host](../scripts/remote-test.mjs) |
| Yükseltme ve yerleşim | 0.10.0 VSIX’inde yazılan taslak aynı masaüstü profiline 0.11.0 kurulduğunda seçili depoda geri geldi. Türkçe ve İngilizce arayüz ve dört kenar çubuğu genişliği tarayıcıda, açık/koyu/yüksek kontrastlı commit akışları kurulu eklentide sınandı. [Arayüz testleri](../scripts/ui-test.mjs) |

Ekran görüntüleri projenin geçici bir klonunda, örnek bir yerel dal ve merge ile alındı. Görünen depo sahibi ve tarihleri GitHub’dan geldi. [Geniş görünüm](images/sidebar-wide.png) · [Dar görünüm](images/sidebar-narrow.png)

## 0.10.0 kenar çubuğu

3 Aralık 2026’da ayrı VS Code profillerine kurulan önizleme VSIX’iyle aşağıdaki kontroller yürütüldü. GitHub Actions her kaynak değişikliği için aynı derlemenin paketini Linux, Windows ve macOS’ta minimum ve kararlı VS Code sürümlerine kurar. İndirilen paketin kaynak commit’i ve özeti arşivdeki `build-record.json` ve `SHA256SUMS` dosyalarındadır. [Güncel çalışmalar ve paketler](https://github.com/KES-KING/git-orchestrator/actions/workflows/verify.yml?query=branch%3Amain)

| Kontrol | 0.10.0 sonucu |
| --- | --- |
| Git ve commit grafiği | 44 otomatik test geçti. Gerçek depolarda üç ebeveynli merge, silinmiş dal, fast-forward, ilk ve diğer ebeveynlere göre dosya farkı, SHA-256 depoda rename ve 200 commit’lik sayfa sınırı doğrulandı. [Grafik ve ebeveyn testleri](../tests/sidebar.test.ts) |
| Kurulu VSIX ve editör | Linux’ta VS Code 1.96.0 ve 1.144.1 ile Activity Bar görünümü açıldı. Depo ve merge seçimi boyunca sekmeler ve etkin metin belgesi korundu. Geçmişten veya çalışma kopyasından bir dosya seçildiğinde yerleşik fark editöründeki iki belge beklenen içerikle eşleşti. [Kurulu eklenti testi](../tests/host.cjs) |
| Yerleşim ve klavye | 320 ve 375 pikselde üç bölüm alt alta, 760 ve 1000 pikselde yan yana kaldı. Türkçe ve İngilizce, geciken commit yanıtı, filtreler ve sanallaştırma sınandı. Gerçek masaüstünde üç temada klavyeyle depo ve commit seçme, stage ve commit işlemleri geçti. Orca, commit satırını ve hazırlama düğmesini seslendirdi. [Tarayıcı testi](../scripts/ui-test.mjs) · [Masaüstü testi](../scripts/desktop-test.mjs) |
| Yükseltme ve uzak host | Gerçek 0.9.0 paketinde kaydedilen seçili depo ve mesaj taslağı aynı profilde 0.10.0’a taşındı. İkinci worktree’nin taslağı ayrı kaldı. Remote SSH ve Dev Containers oturumlarında repo terminali, stage/unstage, rebase yardımcısı ve bağlantı kesintisinden dönüş geçti. [Uzak oturum testi](../scripts/remote-test.mjs) |
| Büyük geçmiş | 10 geçici depo ve 100.000 commit ile ilk 200 commit’in Git’ten okunup ayrıştırılması 377,2 ms sürdü. Aynı sayfanın 40 önbellek okumasında p95 0,0068 ms oldu. Ölçüm yerel Linux hostundaki geçmiş servisine aittir. [Ölçüm betiği](../scripts/benchmark.ts) |

[Geniş kenar çubuğu](images/sidebar-wide.png) · [Dar kenar çubuğu](images/sidebar-narrow.png) · [Kullanıcı kılavuzu](user-guide.md)

## 0.9.0 önizlemesinin doğrulama kaydı

İlk önizlemenin aşağıdaki paket özeti, platform sonuçları ve performans ölçümleri 0.9.0’a aittir. [35 gereksinimin uygulama ve test eşleştirmesi](traceability.md)

### GitHub Actions platform sonuçları

3 Aralık 2026’da `499bd14` commit’i için derleme ve altı kurulu eklenti görevi geçti. Her görev aynı derlemenin VSIX’ini indirdi. Aşağıdaki her hücrede 40 Git testi, temiz profilde kurulum, iki depoyu keşfetme, seçili deponun terminalinde dosya oluşturma, değişikliği algılama, yeniden açma, kaldırma ve sentetik 0.8.0 paketinden yükseltme sınandı. [GitHub Actions çalışma kaydı](https://github.com/KES-KING/git-orchestrator/actions/runs/47080041053)

| GitHub ortamı | VS Code 1.96.0 | VS Code 1.149.0 |
| --- | --- | --- |
| Ubuntu | Geçti | Geçti |
| Windows · Git for Windows | Geçti | Geçti |
| macOS | Geçti | Geçti |

Ubuntu’da masaüstü penceresinde stage/unstage onayı, klavye ve tema kontrolleri ile Kısıtlı Mod da sınandı. Dosya adı örnekleri her platformun desteklediği biçimleri kullanır. Örneğin geçersiz UTF-8 baytları içeren dosya adları Linux’ta sınandı, macOS dosya sistemi bu adları oluşturmayı reddetti. Her derlemenin dosya özeti ve kaynak commit’i indirilen arşivin `SHA256SUMS` ve `build-record.json` dosyalarında bulunur. [Platform iş akışı](../.github/workflows/verify.yml)

### İlk yerel doğrulamada kullanılan paket

| Alan | Değer |
| --- | --- |
| Paket | `artifacts/git-orchestrator.vsix` |
| SHA-256 | `457096f5bd6997c99b492df61747acd964b92a3a02965a30764308af8091f50a` |
| Üzerinde çalışılan kaynak HEAD | `c3fb6719144a83cfa74edca360cc4649aea73c1253fcfd54784f56a39d727ab4` |
| Paket girdilerinin SHA-256 değeri | `46b51f96818f3c5ef34450a0c27fdd51d59547feeae7aa4bba15bc799cf31364` |
| Paket içeriği | 17 dosya. Host ve webview bundle’ları, editör ve askpass yardımcıları, iki dil, ikonlar, kılavuz ve lisanslar. |
| Derleme ortamı | Node.js 26.13.0, npm 11.20.0, esbuild 0.28.2, VSCE 4.1.1 ve kilit dosyasındaki bağımlılıklar. |
| Destek tabanı | Manifest ve VS Code tipleri 1.96.0, Git 2.43.0. Yerel önizleme kimliğiyle kurulur. |

İlk paket çalışma ağacında bekleyen değişikliklerle üretildi. Yukarıdaki kaynak girdisi özeti o pakete aittir. Her yeni derlemede `artifacts/build-record.json` kaynak girdilerinin özetini, çalışma ağacının durumunu ve VSIX içindeki her dosyanın özetini kaydeder. İlk doğrulamada arşiv içindeki kod ve ikonlar derleme çıktılarıyla bayt düzeyinde eşleştirildi, yardımcı dosya izni kontrol edildi. Özgün şartname ve marka paketinin kendi `MANIFEST.sha256` doğrulaması da geçti. [Paket denetimi](../scripts/verify-package.mjs)

### Çalıştırılan doğrulamalar

| Ortam | Sonuç |
| --- | --- |
| Ubuntu 24.04.5 x86_64, sistem Git 2.43.0, LFS kurulu değil | 40 test geçti. Eksik LFS filtresiyle ham dosya stage işlemi durdu. LFS aktarım dalı diğer iki ortamda çalıştı. |
| Aynı Linux host, ayrı Git 2.56.1 ve Git LFS 3.4.1 | 40 test geçti. Gerçek yerel LFS nesne aktarımı, SSH imzalı commit/tag ve reddedilen imza dahil. |
| Ayrı Ubuntu 24.04 konteyner, Git 2.43.0, LFS 3.4.1 | Salt okunur kaynak bağlaması, normal kullanıcı ve geçici depolar ile 40 test geçti. |
| VS Code Linux 1.96.0 · `138f619c86f1199955d53b4166bef66ef252935c` | Temiz VSIX kurulumu, iki depo, yönetim paneli, doğru repo terminali, dış değişikliğin yeniden okunması, aynı profille açma, kaldırma ve yükseltme geçti. |
| VS Code Linux 1.144.1 · `261c84cb1eddf11235f9e2c921425e9663fbe556` | Aynı paket ve yaşam döngüsü geçti. Normal masaüstü penceresinde native onayla stage/unstage, journal sonucu, kapatıp açınca commit taslağı, açık/koyu/yüksek kontrast tema ve klavye odağı sınandı. |
| Güvenilmeyen Linux workspace | Normal VS Code’da kısıtlı panel açıldı. Command Palette üzerinden yenileme reddedildi. Seçilen Git probe dosyası çağrılmadı. |
| Remote SSH 0.128.0, Linux VS Code Server 1.144.1 | İzole anahtar ve sabitlenmiş host anahtarı ile gerçek uzak oturum. Terminal cwd’si uzak Git tarafından doğrulandı. Webview’dan stage/unstage, paket içindeki rebase yardımcısıyla reword, host duraklatma ve yeniden bağlantı geçti. |
| Dev Containers 0.481.0, Linux VS Code Server 1.144.1 | Ayrı kullanıcı profili ile geçici konteynere bağlanıldı. Aynı terminal, index, reword ve kesinti kontrolleri geçti. İki uzak oturumda da doğrulama sunucunun çalışma kopyasından yapıldı. Konteynerin PATH’inde ayrıca Node yoktu. |
| Render ve dil | Chromium’da gerçek webview bundle’ı ve kontrollü mesaj yanıtlarıyla 1152×800 ve 375×812, Türkçe/İngilizce, klavye, filtre ve sanallaştırma sınandı. Dar ekranda yatay taşma görülmedi. Konsol ve sayfa hata denetimi geçti. |
| Paket ve bağımlılıklar | Strict TypeScript ve paket doğrulaması geçti. Bu tarihteki npm audit sonucu 0 bilinen açık. |

Yükseltme için önceki dağıtım bulunmadığından sürümsüz tercihler ve journal üreten bir **sentetik 0.8.0 VSIX** hazırlandı. Gerçek VS Code, bu paketin üzerine teslim edilen 0.9.0’ı kurdu. Eski grup ve sabitleme değerleri korundu. Çekirdek testi eski journal kaydının otomatik komut tekrarı olmadan taşınmasını sınadı. [Kaldırma ve yeniden açılış](../scripts/host-test.mjs) · [Yükseltme testi](../scripts/upgrade-test.mjs) · [Taşıma testi](../tests/edges.test.ts)

Ayrı bir Git aktarımı testinde sunucu normal kullanıcıyla çalıştı ve host anahtarı geçici istemciye sabitlendi. İstemcide özel SSH agent soketi kapalıyken sunucu kimlik doğrulamasını reddetti. Aynı istemci soket açılınca planlı push ve fetch işlemlerini tamamladı ve uzak takip ref’i beklenen commit’i gösterdi. [SSH agent aktarım testi](../tests/ssh-transport.ts)

SSH ve Dev Container kontrolleri aynı fiziksel bilgisayarda, gerçek uzak eklentiler ve sunucu süreçleriyle yürütüldü. Konteyner askıya alındığında son durum görünür kaldı. Uyarı gösterildikten sonra konteynerin çalışması sürdürüldü ve panel uzak dosyanın tekrar unstaged olduğunu okudu. Kurumsal ağ gecikmesi, proxy, donanım anahtarı ve konteynerin farklı mount ile yeniden oluşturulması bu sonucun kapsamı dışındadır. [Uzak oturum testi](../scripts/remote-test.mjs)

### Performans ve erişilebilirlik

Ryzen 7 4800H, 16 mantıksal CPU, 31 GiB RAM, NVMe SSD, Linux 7.0.0-44-generic ve Git 2.43.0 kullanıldı. Geçmiş veri kümesinde toplam 10 repo, doğrusal bir geçmişte 100.000 commit ve bir tracked dosya vardı. [Geçmiş ölçümü](../scripts/benchmark.ts) · [Arayüz ölçümü](../scripts/ui-test.mjs)

| Ölçüm | Sonuç | Ölçüm sınırı |
| --- | ---: | --- |
| 10 repo keşfi | 476,6 ms | Yerel Git ve dosya sistemi, bir soğuk çalıştırma |
| İlk 200 commit, soğuk sayfa | 668,5 ms | Git okuma, parse ve geçmiş servisi |
| İlk 200 commit, sıcak cache p95 | 0,00712 ms | Aynı süreçte 40 cache erişimi. IPC, DOM ve görüntüleme bu sürenin dışında. |
| Yerel etkileşim geri bildirimi p95 | 34,1 ms | Tarayıcıda 40 tekrar, işlem gönderiminden iki animasyon karesine kadar |
| Cache bulunan repo değişimi p95 | 34,6 ms | 10 depo arasında 40 geçiş, kontrollü host yanıtı ve iki animasyon karesi |
| Süreç RSS | 149 MiB | 100.000 commit’lik fixture’ı üreten benchmark sürecinden ölçüm sonu örneği |

Gerçek masaüstünde yüksek kontrast ve bir kademe büyütmeyle klavyeden geçmiş açıldı. Commit düğmesi ve parent bilgisi erişilebilirlik ağacında doğrulandı. Tarayıcı testinde hareket azaltma tercihi ve dar Türkçe panel kullanıldı. Orca 46.1 ayrı bir X11 ekranı ve AT-SPI oturumunda gerçek Git Orchestrator panelini okudu. Seslendirme kaydında staging düğmesinin adı ve klavyeyle seçilen commit'in düğme rolü bulundu. İnsanla ekran okuyucu deneyimi, kapsamlı platform erişilebilirliği ve yoğun birleşmeli çok dosyalı geçmişlerin kullanım ölçümü açık. [Orca kontrolü](../scripts/test-orca.sh) · [Masaüstü testi](../scripts/desktop-test.mjs) · [Tarayıcı testi](../scripts/ui-test.mjs)

### Bölüm 27 kabul durumu

| Kapı | Bu teslimdeki durum |
| --- | --- |
| 1. Çoklu repo ve günlük Git işleri | Linux’ta gerçek Git testleri ve kurulu paket üzerinden tipik günlük iş akışı geçti. Ayrı sunucuda reddedilen batch hedefi kendi kaydından yeniden gönderilebiliyor. |
| 2. Gelişmiş Git işleri | Çatışmada devam/iptal/atlama, interactive rebase, worktree, stash, submodule ve LFS için kaynak ve regresyon kanıtı mevcut. Windows’ta worktree yol ayracı ve kirli çalışma kopyasının korunması gerçek Git ile doğrulandı. |
| 3. Teşhis ve kurtarma | Reddedilen hook, kilit, iptal, belirsiz gönderim, eksik filtre ve yedek yazma hatası sınandı. Dosya, symlink ve index gerçek depoda geri yüklendi. |
| 4. Entegrasyon ve kritik hata kabulü | Kaydedilen üç çekirdek çalışmasında sıfır başarısız test. Nihai P0/P1 incelemesi destek matrisinin tamamlanmasına ve ürün sahibinin değerlendirmesine bağlı. |
| 5. Platformlar | Linux, Windows/Git for Windows ve macOS’ta kurulu paket doğrulandı. Linux hedefli Remote SSH ve Dev Containers oturumları ayrıca sınandı. Gerçek WSL2 oturumu açık. |
| 6. Dil, erişilebilirlik ve performans | İki dil, üç masaüstü tema türü, klavye, sınırlı performans veri kümesi ve Linux’ta Orca seslendirmesi doğrulandı. İnsanla uçtan uca ekran okuyucu kabulü açık. |
| 7. Kurulum, yükseltme ve belgeler | Temiz kurulum, yeniden açma, kaldırma ve sentetik önizlemeden yükseltme üç işletim sisteminde ikişer VS Code sürümüyle geçti. Kılavuz, ayarlar, sınırlamalar ve değişiklik günlüğü teslim edildi. |
| 8. Yayın kimliği ve içerik | Test edilen dosya ve SHA-256 sabit. Mevcut depo GPLv3 lisansı ve üçüncü taraf bildirimleri pakette. Nihai publisher, lisansın ürün sahibi tarafından teyidi ve Marketplace yetkisi açık. |

Kararlı sürüm için gerçek WSL2 oturumu, kullanıcıyla ekran okuyucu kabulü, ürün sahibinin son hata incelemesi ve Marketplace yayıncı yetkisi açık. Önizleme VSIX’i GitHub Actions üzerinden indirilebilir. [Paket üreten çalışmalar](https://github.com/KES-KING/git-orchestrator/actions/workflows/verify.yml?query=branch%3Amain) · [Yayın iş akışı](../.github/workflows/publish.yml)

## Yeniden çalıştırma

Repo kökünde `npm ci`, `npm test`, `npm run package` ve `npm run benchmark` çalıştırılabilir. Paket bütünlüğü `artifacts` dizininde `sha256sum -c SHA256SUMS` ile kontrol edilir. Yeni paketleme ayrı bir dosya özeti üretebilir. Yukarıdaki değer bu test oturumunda dağıtılan dosyaya aittir.

Kurulu Linux VS Code ile `GO_HOST_UI=1 npm run test:host` gerçek masaüstü testlerini açar. Ekransız Linux’ta Xvfb kullanılır. Başka bir sürüm için `GO_VSCODE_BIN` yürütücü yolunu veya `GO_VSCODE_VERSION` sürümünü seçer. `npm run test:ui` tarayıcı testlerini çalıştırır. Linux’ta Orca, Xvfb ve D-Bus kuruluysa `bash scripts/test-orca.sh` ayrı bir ekran ve profil kullanarak commit ve komut adlarının seslendirme kaydına ulaştığını denetler. Uzak test için Docker, OpenSSH, kurulu VS Code ve Microsoft Remote SSH/Dev Containers uzantılarını içeren ayrı bir dizin gerekir. `GO_REMOTE_PLUGINS=<dizin> GO_TEST_DISCONNECT=1 npm run test:remote` yalnız komutun oluşturduğu konteyneri duraklatıp yeniden başlatır.

İlk önizlemenin makine özeti, test çıktıları ve seçilmiş ekran görüntüleri yerel olarak `artifacts/qa/` altında bulunur. [Kullanıcı kılavuzu](user-guide.md) · [Sürüm değişiklikleri](../CHANGELOG.md)
