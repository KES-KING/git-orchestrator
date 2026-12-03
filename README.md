# Git Orchestrator

Git Orchestrator, birden fazla Git deposunda hangi worktree, branch ve uzak hedef üzerinde çalıştığınızı VS Code içinde gösterir. Değişiklikleri satır düzeyinde hazırlayabilir, geçmişi inceleyebilir, rebase planını düzenleyebilir ve gönderim sonucunu her hedef için ayrı takip edebilirsiniz.

## Kurulum

Yerel önizleme paketini **Extensions → … → Install from VSIX** ile kurun. Kurulu profilde komut satırı karşılığı aşağıdadır.

```sh
code --install-extension artifacts/git-orchestrator.vsix
```

Bir Git klasörünü açıp Activity Bar’da **Git Orchestrator** simgesini seçin. **Git Orchestrator: Open Git Orchestrator** komutu yönetim ekranını açar. Kısıtlı modda Git çalıştırmak için VS Code’un çalışma alanı güveni gerekir.

## Kullanım

- **Depolar** görünümünde depoları arayın, gruplandırın ve sabitleyin. Uzak takip sayıları yereldeki son gözleme aittir.
- **Değişiklikler** görünümünde bir dosyaya tıklayarak diff’i açın. Staged ve unstaged değişiklikler ayrı listelenir. Commit taslağı her worktree için saklanır.
- **Geçmiş** görünümünde dosya, ref, tarih, yazar veya mesaj filtresi kullanın. Commit ayrıntılarında merge ebeveynini seçebilirsiniz.
- **Branch ve etiketler** üzerinden ref’leri inceleyin. **Depo işlemi** menüsü branch, tag, remote, merge, rebase, stash, worktree, submodule, LFS ve kurtarma komutlarını açar.
- **İşlemler** görünümünde adımları ve uzak hedef sonuçlarını inceleyin. Birleşik commit ve gönderim sırasında hook incelenen içeriği değiştirirse yeni commit incelemeye bırakılır.

[Kurulum, ayarlar, kurtarma ve sorun giderme](docs/user-guide.md) · [Doğrulama ve kabul durumu](docs/verification.md) · [Tasarım kararları](docs/decisions.md) · [Uygulama şartnamesi](Git-Orchestrator-Uygulama-Paketi-v1.0/git-orchestrator-uygulama-paketi/uygulama-raporu.md)

## Kaynaktan çalıştırma

Git 2.43+, VS Code 1.96+ ve geliştirme araçları için Node.js 22.12+ kullanın. Kurulu VSIX, yardımcı süreçleri extension host’un runtime’ı ile başlatır.

```sh
npm ci
npm test
npm run package
npm run test:host
npm run test:ui
npm run benchmark
```

Kaynak klasörünü VS Code ile açıp **F5 → Git Orchestrator** seçerek ayrı bir Extension Development Host başlatabilirsiniz. Paketleme çıktısı `artifacts/git-orchestrator.vsix` dosyasıdır. Üretim yayıncısı ve platform kabulü bekleyen bu dağıtımın yerel kimliği `local-preview.git-orchestrator`, sürümü `0.9.0` olarak belirlenmiştir.

## English

Open a trusted Git workspace and choose **Git Orchestrator** in the Activity Bar. Select a repository to inspect its changes, draft a commit, browse the commit graph or manage refs. **Run Repository Action** opens the complete operation menu. Review the repository, refs and command steps before execution. **Operations** keeps the outcome of each push endpoint and provides a local diagnostic report preview. Set `gitOrchestrator.language` to `en`, `tr` or `auto`.

The repository includes the [GNU GPL version 3](LICENSE) and [third-party notices](THIRD_PARTY_NOTICES.md).
