# Kullanıcı kılavuzu

## Depo seçimi ve günlük işler

Activity Bar’da Git Orchestrator’u seçin. Geniş kenar çubuğunda soldan sağa **Depolar**, **Commit grafiği** ve **Değişiklikler** görünür. Dar kenar çubuğunda bu bölümler alt alta yerleşir. Bölüm adını seçerek daraltıp genişletebilirsiniz. Depo listesindeki satır aktif branch’i ve değişen dosya sayısını gösterir. Uzak bağlantıda host adı listenin altında görünür. Depo seçtikten sonra **Depolar → …** menüsünden o worktree için terminal açabilir, depoyu sabitleyebilir veya gruplayabilirsiniz.

Seçili depoyu **Depolar → … → Depoyu listeden kaldır** ile kaldırabilirsiniz. Bu çalışma alanı, otomatik bulunan depolar için de seçiminizi hatırlar. **Depo ekle** ile aynı klasörü tekrar seçtiğinizde taslak, grup ve sabitleme tercihleriniz kullanılabilir.

Seçtiğiniz depo satırının altında ayrıntılar açılır. Aynı satıra yeniden tıklayarak kapatabilirsiniz. GitHub için önce `origin`, yoksa ilk remote kullanılır. Sahip adı ve hesap türü GitHub'dan gelir. Çizginin sol ucu oluşturulma, sağ ucu son gönderim tarihidir. Bunlar aynı ana denk gelirse tek nokta görünür. Özel depo için **GitHub ile giriş yap** seçeneği sunulabilir. Yerel depoda ve çevrimdışıyken etiketler **İlk görülen commit** ve **Son commit** olur. Sığ bir klonda ilk görülen commit klonun geçmiş sınırında olabilir. Boş depoda bilinmeyen tarih çizgiyle gösterilir.

![Dar kenar çubuğunda depo ayrıntıları, dal seçimi, dosya simgeleri ve düzenlenebilir commit taslağı](images/sidebar-narrow.png)

Yeni repo için **Initialize** ya da **Clone** komutunda üst klasörü seçip yeni bir klasör yolu girin. Hedef varsa içi boş olmalıdır. Manuel ekleme ve workspace köklerinden sınırlı derinlikte keşif desteklenir. Açık bir bare repoda geçmiş, ref ve fetch gibi işlemler kullanılabilir.

**Değişiklikler** bölümünde dosya adına tıklamak VS Code fark editörünü açar. Satırdaki **+** ile dosya hazırlanır, **−** ile hazırlananlardan çıkarılır. Klavyeyle dosyaya odaklanınca işlem düğmeleri görünür. **Shift+F10** dosyanın menüsünü açar. Staged için HEAD–index, unstaged için index–çalışma kopyası kullanılır. Dosyanın bağlam menüsündeki **Blok veya satır hazırla** içinde tek tek satırları veya bütün blokları seçin. Kısmi hazırlama yeni metin dosyalarında da çalışır. Dosya türü, mod değişikliği, rename veya Git LFS işaretçisi satır seçimini engelliyorsa dosya düzeyinde hazırlama kullanın. UTF-8 ile kayıpsız gösterilemeyen POSIX yollarında dosya düzeyi staging ham baytlarla yapılır. Birleşmiş Git kaydı ve ayrı çalışma değişikliği aynı dosya için iki listede görülebilir.

**Toplu hazırlama.** Hazırlanmamış değişiklikler başlığındaki **+** tüm sayfalardaki dosyaları tek seferde hazırlar. Yok sayılan dosyalar ve çözülmemiş çakışmalar kendi durumlarını korur. **Ctrl+tık** (macOS’ta **⌘+tık**) seçimdeki dosyayı ekler veya çıkarır. **Shift+tık** son seçim noktasından tıkladığınız satıra kadar seçer. **Ctrl+Shift+tık** aralığı önceki seçime ekler. Sayılı **+** veya **−** seçili dosyalara uygulanır. Klavyede ok tuşlarıyla gezinip **Boşluk** ile tek dosyayı, **Shift+ok** ile aralığı seçebilirsiniz.

**Silinen dosyayı geri getirme.** Silinen dosyanın **D** satırındaki geri alma simgesini veya bağlam menüsündeki **Silinen dosyayı geri getir** komutunu kullanın. Henüz hazırlanmayan bir silmede kaynak, Git index’indeki son içeriktir. Silmeyi hazırladıysanız kaynak, etkin dalın son commit’idir ve silme hazırlıktan çıkarılır. Bu işlem Git’in kaydettiği dosyalarda kullanılabilir. Aynı yolda yeni bir dosya varsa eklenti onu korur.

Dosya satırları, Dosya Gezgini'nde kullandığınız **Preferences: File Icon Theme** seçimini izler. Tam dosya adı, bileşik uzantı ve dosyanın VS Code dili eşleşmelerde kullanılır. `files.associations` ile tanımladığınız eşlemeler de desteklenir. **None** seçildiğinde simgeler gizlenir. Uzak SSH veya container oturumlarında yerleşik Seti, Minimal ve VS Code Modern temaları paketle gelir. Özel bir temanın kaynakları çalışma alanı hostunda da kuruluysa o tema okunur.

## Commit mesajı ve geçmiş

**Günlük commit etkinliği** commit grafiğinin üstündedir. Üst satırda seçili dalın toplam commit sayısını ve ilk–son tarihlerini okuyabilirsiniz. En fazla yedi gün tek sıra, daha uzun geçmiş haftalık sütunlar halinde görünür. Bir karenin üzerine geldiğinizde, dokunduğunuzda veya klavyeyle seçtiğinizde o tarihin tam sayısı gösterilir. Uzun geçmişte yatay kaydırabilirsiniz. Haftalık düzende sağ/sol ok bir hafta, yukarı/aşağı ok bir gün ilerletir. Home ve End ilk ve son güne gider.

Takvim seçili dalın ucundan erişilebilen her commit’i bir kez sayar. **Grafik işlemleri → Tüm dalları göster** seçildiğinde yerel dallar, uzak takip dalları, etiketler ve HEAD birlikte sayılır. Bir merge commit’i de bir commit olarak sayılır. Gün, Git’teki yazar tarihinin kendi saat dilimine göre belirlenir. Sığ bir klonda görülebilen tarih aralığı işaretlenir ve klon derinleştirilince takvim güncellenir. Commit listesinde yaptığınız arama sırasında takvim seçili geçmişin tamamını göstermeye devam eder. [Git tarih biçimleri](https://git-scm.com/docs/pretty-formats)

Commit mesajını **Değişiklikler** bölümündeki kutuya yazın. **Commit** veya **Ctrl+Enter** (macOS’ta **⌘+Enter**) hazırlanan içeriği doğrudan commit eder. Çalışma kopyasında veya hazırlama alanında dosya kaldığı sürece ana işlem **Commit** olur. Çalışma kopyası temizlendiğinde ve gönderilecek commit varsa **Gönder (N)** düğmesine tıklayın. Hedefi düğmenin üzerine gelerek görebilirsiniz. Yeni bir dalda sayı, hedef depoda bilinen dalların henüz içermediği commit’lerden hesaplanır. İlk gönderim uzak dalı izlemeye başlar. **Değişiklikler → … → İşlemler** sonuçları gösterir.

En az bir dosya hazırladığınızda kutudaki ışıltı simgesi etkinleşir. **Commit mesajı üret** yalnızca Git index'ine eklenen farkı okur. Aynı dosyadaki hazırlanmamış satırlar model girdisinin dışında kalır. VS Code'da kullanılabilir Copilot modeli varsa önceliklidir. Diğer durumlarda erişilebilir bir model veya dosya adlarıyla işlem türlerini özetleyen yerel öneri kullanılır. Mesajı göndermeden önce düzenleyebilirsiniz. Öneri hazırlanırken yazmaya başlarsanız yazdığınız metin korunur.

Dal seçicisinin solundaki **Commit grafiğini yenile** düğmesini fareyle, Enter veya Boşluk tuşuyla kullanabilirsiniz. Seçili deponun yerel dalları ve commit’leri yeniden okunur. Geçmiş ve takvim hazır olunca dönen ok durur. Aktif filtre ve commit mesajı taslağı korunur.

Commit ve push düğmesi işlem boyunca durumunu gösterir. Push tamamlanınca gönderilecek commit sayısı güncellenir. Git gönderimi reddederse kalan commit’leri tekrar gönderebilirsiniz. VS Code’da **Workbench: Reduce Motion** ayarı veya işletim sisteminin azaltılmış hareket tercihi etkinse işlem metni sabit simgeyle gösterilir.

Grafik başlığındaki dal adına tıklayıp yerel veya uzak takip dalını seçin. Listeyi ok tuşlarıyla gezebilir, Enter ile seçebilir, Escape ile kapatabilirsiniz. Uzak dalı izleyen bir yerel dal varsa o açılır. Gerekirse Git yeni bir takip dalı oluşturur. Hedefteki dosyalar yerel değişikliklerinizle çakışırsa geçiş durur. Başarılı geçişte HEAD ve değişiklikler yeni çalışma durumuna geçer. Liste ve takvim seçilen dala geçer. Ortak atalar ve bu dala birleştirilmiş commit’ler görünür. **Tüm dalları göster** ile diğer dalların bağımsız commit’lerini de görebilirsiniz.

**Yeni dal oluştur ve geç…** ile bir ad girin. Dal, açık commit’ten başlar ve düzenlemelerinizi taşır. Dalı silmek için başka bir dala geçip listede hedef dalın çöp kutusunu seçin. Onay penceresi yerel dalın adını gösterir. **İptal** işlemi sonlandırır. **Yedekle ve sil** henüz birleşmemiş dalı silmeden önce son commit’i bir kurtarma referansına kaydeder. Başka bir çalışma kopyasında açık olan dallar listede kilit simgesi taşır.

**Commit grafiği** topolojik sırayla 200’er commit yükler. Renkli hatlar ve çift halkalı merge düğümleri dalların ayrıldığı ve birleştiği yerleri gösterir. Etiketler doğrudan işaret ettikleri commit üzerindedir. Bir satıra tıklayın veya klavyeyle odaklanıp Enter’a basın. Tam SHA, mesaj, yazar, kaydeden, saat dilimleri ve ebeveynler grafiğin altında açılır. Tam SHA’yı yanındaki simgeyle panoya kopyalayabilirsiniz.

Merge’de varsayılan dosya farkı ilk ebeveyne göredir. **Ebeveynle karşılaştır** ile başka bir ebeveyn seçin ve dosyaya tıklayın. **Birleşik merge farkı** Git’in combined diff çıktısını gösterir. **Bu merge ile gelen commit’ler** diğer ebeveynlerden ulaşılan, ilk ebeveynin geçmişinde olmayan commit’leri bir kez listeler. Fast-forward işleminde çizgi doğrusal devam eder. Silinmiş dalın adı tahmin edilmez. Sığ klonda eksik ebeveyn belirtilir.

Grafiğin filtre simgesi ref, yazar, tarih, mesaj veya dosya yoluna göre aramayı açar. **Grafik işlemleri** menüsünde iki ref’i karşılaştırabilir veya etkileşimli rebase başlatabilirsiniz. Ortak taban karşılaştırmasında birden fazla merge-base varsa tabanı seçin.

Aktif çalışma alanı hostu yanıt vermeyi keserse panel son gözlemi korur ve tekrar bağlantıda durumu yeniler. Bu sırada yeni bir Git işlemi gönderilemez.

Rebase için eski tabanı (hariç) ve yeni tabanı girin. Etkileşimli planda Git’in ürettiği sırayı inceleyin. Pick, reword, edit, squash, fixup ve drop satırlarını düzenleyip onaylayın. Merge yapısı korunurken sabit yapısal satırların arasındaki gruplar kendi içinde sıralanabilir. Çekirdek editör serbest exec satırlarını reddeder. Reword ve squash mesajları ayrı editörde açılır. Edit veya çatışma durağında repo durumu yeniden okunur. Çözüm dosyasını kaydedip stage edin, ardından Continue seçin. Skip geçerli commit’i atlar. Abort sırasında çözüm çalışmaları değişebilir. Önceden alınan koruma ref’i commit ucunu saklar. Yeni taban veya oynatılacak commit’ler yok sayılan yerel bir dosyayı etkiliyorsa plan durur. Dosyayı koruyup yeniden inceleyin.

Cherry-pick/revert sırasını OID’lerle girin. Merge commit için ana ebeveyn seçilir. Stash kapsamı tracked, staged, untracked veya ignored olabilir. Stash apply, pop veya drop seçiminde incelenen stash OID’si doğrulanır.

## Gün, gönderim ve karşılaştırma

Takvim karesine tıklayın veya oklarla odaklanıp **Enter** ya da **Boşluk** tuşuna basın. Filtre ilk sayfanın öncesine de uygulanır. Yazarın kaydedilmiş yerel günü esas alınır. Boş günde liste boş görünür. Günün yanındaki **×** ile gün filtresini kaldırın.

Depo satırındaki **↑3** yerel dalda bulunup takip edilen dalda bulunmayan üç commit’i listeler. **↓2** ters yöndeki iki commit’i gösterir. Ekrandaki zaman son fetch’e aittir. Uzak depoyu yeniden okumak için **Fetch** kullanın. Özel bir push hedefi ya da birden fazla gönderim hedefi yapılandırdıysanız bu sayaçlar takip edilen dalı gösterir. Tek bir gönderim hedefi belirlenemediğinde **Push** komutu hedefi seçmenizi ister.

İlk commit’in sağ tık veya **Shift+F10** menüsünden **Karşılaştırmak için seç** seçeneğini kullanın. İkinci commit’te **Seçilen commit ile karşılaştır** seçeneği çıkar. İlk seçim eski, ikinci seçim yeni ağaçtır. Her dosyada eklenen ve silinen satır sayıları, yeniden adlandırmalarda iki yol, ikili dosyalarda dosya türü gösterilir. Bir dosyaya tıkladığınızda bu iki commit’teki içerikleri karşılaştırılır. Aynı ağaç içeriğinde sonuç sıfır dosyadır.

## İşler ve GitHub kontrolleri

**Depolar → … → Yeni iş kaydet…** içinde işe bir ad verin, çalışma alanındaki depoları işaretleyin ve her biri için yerel dal seçin. İş seçimi çalışma alanına kaydedilir. Kaydedilmiş dal başka bir açık worktree’deyse değişiklik sayısı o çalışma kopyasından gelir. Açık olmayan dalda uzak dalla arasındaki fark okunabilir. Silinen dal veya ulaşılamayan depo ayrıca belirtilir. İş adını seçerek iş değiştirebilir, **…** menüsünde üyeleri düzenleyebilir veya işi kaldırabilirsiniz. Dal satırına tıklamak geçmişi o dala göre filtreler. Çalışma kopyasında dal değiştirmek için grafiğin dal seçicisini kullanın.

GitHub’da açık PR bilgisi, genişlettiğiniz deponun etkin dalı için okunur. İzlenen uzak dal tanımlıysa onun adı, diğer durumlarda yerel dalın adı kullanılır. Fork’un üst deposu da aranır. Birden fazla eşleşmede en son güncellenen açık PR görünür. **PR #…** satırını genişletmek kontrol adlarını ve sonuçları açar. **Kontrolleri yenile** yeniden sorgular. Kontrol erişimi eksikse eksik bilgi işaretlenir. Özel depolar için depo ayrıntılarındaki GitHub oturumunu kullanabilirsiniz.

## GitHub güncellemeleri

`gitOrchestrator.githubUpdates` makine ayarı üç değer alır. `auto` kararlı sürümü indirip VS Code’un VSIX kurucusuna verir. `notify` sürümü bildirir ve kurulumu seçmenizi bekler. `off` arka plan kontrolünü kapatır. VS Code’un `extensions.autoCheckUpdates` ayarı kapalıysa arka plan kontrolü durur. `extensions.autoUpdate` kapalıysa otomatik kurulum bildirimle yapılır. Komut Paleti’ndeki **GitHub Güncellemelerini Denetle** komutu bu ayarlarda da kullanılabilir.

Güncelleyici bu projenin GitHub Releases sayfasındaki kararlı sürümleri okur. Paketi indirdikten sonra GitHub’ın yayınladığı SHA-256 özetiyle, VSIX’in içindeki eklenti kimliğiyle ve sürüm numarasıyla eşleştirir. Bildirimde **Pencereyi yeniden yükle** seçildiğinde yeni sürüm etkinleşir. 0.12.0 ve daha eski kurulumlar güncelleyiciyi ilk kez almak için güncel VSIX’i elle kurmalıdır. [Son kararlı sürüm](https://github.com/KES-KING/git-orchestrator/releases/latest) · [VS Code’da VSIX kurulumu](https://code.visualstudio.com/docs/configure/extensions/extension-marketplace#_install-from-a-vsix)

## Fetch, push, worktree ve alt projeler

**Değişiklikler** başlığında sırasıyla **Fetch**, **Pull** ve **Push** bulunur. Fetch izlenen remote'u veya tek yapılandırılmış remote'u kullanır. Pull ve push, etkin dalın izlediği dala göre hedefi doldurur. Özel push yapılandırmasında veya hedef belirsizse seçimi siz yaparsınız. **… → Zorla gönder (force-with-lease)** yeniden yazdığınız geçmişi göndermek içindir. İşlem başında okunan uzak commit kimliği lease'e bağlanır. Hedef bu arada değişirse Git güncellemeyi reddeder.

Pull için ff-only, merge veya rebase seçin. Ayrıntılı Fetch komutunda prune ve tag seçeneklerini belirleyin. Push için kaynak branch, remote ve hedef branch’i seçin. Gönderim uçları ayrı doğrulanır. Lease hedefte gözlenen OID’ye bağlıdır. Belirsiz sonuçta önce hedefler tekrar okunur. Toplu gönderimde her repo kendi işlem kaydına sahiptir. Commit gerçekleşip gönderim kesildiyse yeniden deneme tamamlanan commit’i tekrar oluşturmadan gönderimi yürütür.

Bir worktree’yi **Başka pencerede aç** komutuyla açabilirsiniz. Kirli veya kilitli hedefler kaldırma işleminde korunur. Alt projenin HEAD’i, üst projenin gitlink’i ve iç değişiklikleri ayrı incelenir. **Kayıtlı gitlink’e güncelle** detached HEAD oluşturabilir. LFS kuruluysa nesne indirmek için **LFS nesnelerini indir** komutunu kullanın. SSH agent, credential helper, hook, imza ve LFS filtreleri seçilen hosttaki Git yapılandırmasını kullanır.

## Kurtarma

Soft reset önceki commit ucunu korur. Mixed/hard reset, discard ve clean incelenen dosyalar için yerel koruma oluşturur. Dosya veya symlink içeriği, mod ve index kaydı yedeğe girer. Desteklenmeyen dosya türü, kapsam veya yazma hatası işlemi durdurur. **Korunan dosyaları ve index kayıtlarını geri yükle** işlemi seçili yedeğin kapsamına uygulanır. Restore öncesinde güncel içerik için de bir yedek alınır. Branch ucuna dönmek için reflog veya koruma ref’inden yeni kurtarma branch’i oluşturun. Yedekler çalışma alanına ait eklenti storage alanındadır. Kurtarma ref’leri Git deposundadır. Doğrulanmış bir yedeği **Kurtarma yedeğini sil** ile kaldırabilirsiniz. Git GC ve lock temizliği otomatik çalışmaz.

## Ayarlar ve gizlilik

| Ayar | Varsayılan ve etkisi |
| --- | --- |
| gitOrchestrator.language | auto, en veya tr |
| gitOrchestrator.gitPath | Host PATH’inde bulunan Git. Özel değer mutlak yol ve kullanıcı/host ayarıdır. Yürütücü ayarları pencere yeniden açıldığında uygulanır. |
| gitOrchestrator.discoveryDepth / exclude | 3 seviye. Bağımlılık ve derleme klasörleri varsayılan listede bulunur. |
| gitOrchestrator.autoFetchMinutes / autoFetchRemote | Varsayılan 0 dakika ve boş remote. İkisi de seçilince yalnız belirlenen remote için tags/prune kapalı getirme çalışır. Hata alan depo, kullanıcı başarılı bir fetch yapana veya ayarı değiştirene kadar bekler. |
| gitOrchestrator.processLimit / timeout | 4 süreç ve 120 saniye. Ağ ve editör bekleme süresini hosta göre artırabilirsiniz. |

Depo ayrıntılarını açmak GitHub API'sine o deponun adını gönderir. GitHub hesabına erişimi VS Code yönetir. Commit mesajı üretimini siz başlatırsınız. Bu işlem bir model kullanıyorsa hazırlanan farkın sınırlı bir bölümü sağlayıcıya gönderilir. Yerel özet cihazınızda oluşturulur. Doğal Git ağ işlemleri seçilen remote’u kullanır. Eklenti telemetri toplamaz. İşlem kayıtları yerel olarak 7 gün, en fazla 20 MiB ve 1.200 kayda kadar saklanır. Teşhis dosyasında kullanıcı metinleri, ham komut çıktısı, ref adları ve tam yollar bulunmaz. Önizlenen JSON’u **Bu raporu kaydet** ile dışa aktarın. Günlüğü temizlemek için Command Palette’de **Clear Operation Journal** seçin. Kurtarma yedekleri ayrı saklanır.

## Sorun giderme ve sürüm değişimi

- **STALE_PLAN / STALE_DIFF** görülürse yenileyip aynı dosya, branch veya hedefi tekrar inceleyin.
- **LOCK** görülürse terminal veya başka penceredeki aktif Git işlemini inceleyin. **OBJECT_UNAVAILABLE** için seçili ref ve shallow/partial durumu ile **Nesne bağlantılarını denetle** çıktısını karşılaştırın.
- **AUTH / SIGNING / LFS** durumunda **Host ve Git ortamı** ve **LFS durumu** üzerinden doğru yürütücü, agent ve helper ortamını kontrol edin. Kimlik doğrulamasını repoyu barındıran hostta tamamlayın.
- Çalışma alanı yeniden açıldığında Git işaretleri ve kesilmiş işlem kayıtları uzlaştırılır. Kurtarma için disk üzerindeki mevcut merge/rebase oturumunu inceleyin.
- Önceki pakete dönmek için aynı profile önceki VSIX dosyasını kurup pencereyi yeniden yükleyin. Git geçmişi ve uzak gönderimler ayrı kalır. Kaldırma komutu `code --uninstall-extension local-preview.git-orchestrator` şeklindedir.
- Windows, macOS ve uzak ortamların doğrulama durumu kaynak depodaki kabul kaydında izlenir. Tarayıcıya özel vscode.dev ortamında sistem Git yürütücüsü kullanılamaz.
