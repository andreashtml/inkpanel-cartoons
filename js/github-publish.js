/* ==========================================================================
   InkPanel GitHub Atomic Publisher (js/github-publish.js)
   Converts local PDF/image cartoon drafts into crisp web JPEGs and commits
   them + updated data/catalog.json to GitHub in one atomic commit, triggering
   an automatic Netlify deploy.
   ========================================================================== */

(function (global) {
  const GH_API = 'https://api.github.com';

  function dataUrlToBase64(dataUrl) {
    const idx = dataUrl.indexOf(',');
    return idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl;
  }

  function utf8ToBase64(str) {
    const bytes = new TextEncoder().encode(str);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  }

  function base64ToUtf8(b64) {
    const cleaned = b64.replace(/\s/g, '');
    const binary = atob(cleaned);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  }

  async function ghFetch(url, token, options = {}) {
    const res = await fetch(url, {
      ...options,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        ...(options.headers || {})
      }
    });
    if (!res.ok) {
      let detail = '';
      try {
        const errBody = await res.json();
        detail = errBody.message || JSON.stringify(errBody);
      } catch {
        detail = res.statusText;
      }
      throw new Error(`GitHub API ${res.status}: ${detail}`);
    }
    return res.json();
  }

  async function createBlob(owner, repo, token, base64Content) {
    const data = await ghFetch(
      `${GH_API}/repos/${owner}/${repo}/git/blobs`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({
          content: base64Content,
          encoding: 'base64'
        })
      }
    );
    return data.sha;
  }

  async function publishDraftsToGitHub({
    owner,
    repo,
    branch = 'main',
    token,
    localCartoons,
    localChapters,
    fallbackCatalog,
    onProgress
  }) {
    const report = (pct, msg) => {
      if (typeof onProgress === 'function') onProgress(Math.round(pct), msg);
    };

    if (!owner || !repo || !token) {
      throw new Error('Please fill in GitHub username, repository name, and Personal Access Token.');
    }

    report(4, 'Connecting to GitHub repository...');

    // 1. Resolve branch head & base tree
    const refData = await ghFetch(
      `${GH_API}/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(branch)}`,
      token
    );
    const latestCommitSha = refData.object.sha;

    const commitData = await ghFetch(
      `${GH_API}/repos/${owner}/${repo}/git/commits/${latestCommitSha}`,
      token
    );
    const baseTreeSha = commitData.tree.sha;

    // 2. Fetch live data/catalog.json from GitHub so we merge cleanly
    report(8, 'Reading live data/catalog.json...');
    let catalog = JSON.parse(JSON.stringify(fallbackCatalog || {
      siteTitle: 'InkPanel',
      siteTagline: 'Illustrated Cartoons & Graphic Chapters',
      cartoons: []
    }));

    try {
      const catFile = await ghFetch(
        `${GH_API}/repos/${owner}/${repo}/contents/data/catalog.json?ref=${encodeURIComponent(branch)}`,
        token
      );
      if (catFile && catFile.content) {
        catalog = JSON.parse(base64ToUtf8(catFile.content));
      }
    } catch {
      // If catalog.json doesn't exist yet on remote, proceed with fallbackCatalog
    }

    if (!Array.isArray(catalog.cartoons)) catalog.cartoons = [];

    // Estimate total upload units for smooth progress bar
    let totalUnits = localCartoons.length + 2;
    for (const ch of localChapters) {
      totalUnits += Math.max(1, ch.pageCount || 1);
    }
    let doneUnits = 0;
    const stepUnit = (msg) => {
      doneUnits++;
      const pct = 10 + (doneUnits / totalUnits) * 80;
      report(Math.min(92, pct), msg);
    };

    const treeEntries = [];

    // 3. Add/update new cartoons and upload their covers
    for (const lc of localCartoons) {
      const coverPath = `comics/${lc.id}/cover.jpg`;
      if (lc.coverDataUrl) {
        stepUnit(`Uploading cover for "${lc.title}"...`);
        const sha = await createBlob(
          owner,
          repo,
          token,
          dataUrlToBase64(lc.coverDataUrl)
        );
        treeEntries.push({
          path: coverPath,
          mode: '100644',
          type: 'blob',
          sha
        });
      }

      const existing = catalog.cartoons.find((c) => c.id === lc.id);
      if (!existing) {
        catalog.cartoons.push({
          id: lc.id,
          title: lc.title,
          author: lc.author || 'Creator',
          category: lc.category || 'Other',
          tags: lc.tags || [],
          description: lc.description || '',
          cover: coverPath,
          aspectRatio: lc.aspectRatio || '16/9',
          createdAt: lc.createdAt || new Date().toISOString(),
          chapters: []
        });
      }
    }

    // 4. Render & upload every page of every local chapter
    for (const ch of localChapters) {
      const targetCartoon = catalog.cartoons.find((c) => c.id === ch.cartoonId);
      if (!targetCartoon) continue;
      if (!Array.isArray(targetCartoon.chapters)) targetCartoon.chapters = [];

      const pagePaths = [];

      if (ch.type === 'pdf' && ch.pdfBlob) {
        const pdfDoc = await global.PdfEngine.loadPdfDocument(ch.pdfBlob);
        for (let p = 1; p <= pdfDoc.numPages; p++) {
          stepUnit(`Optimizing & uploading "${ch.title}" — page ${p}/${pdfDoc.numPages}...`);
          const dataUrl = await global.PdfEngine.renderPdfPageToDataUrl(
            pdfDoc,
            p,
            2048,
            0.88
          );
          const pageName = `page-${String(p).padStart(2, '0')}.jpg`;
          const pagePath = `comics/${ch.cartoonId}/${ch.id}/${pageName}`;
          const sha = await createBlob(
            owner,
            repo,
            token,
            dataUrlToBase64(dataUrl)
          );
          treeEntries.push({
            path: pagePath,
            mode: '100644',
            type: 'blob',
            sha
          });
          pagePaths.push(pagePath);
        }
      } else if (ch.type === 'images' && Array.isArray(ch.imageBlobs)) {
        for (let i = 0; i < ch.imageBlobs.length; i++) {
          const p = i + 1;
          stepUnit(`Optimizing & uploading "${ch.title}" — page ${p}/${ch.imageBlobs.length}...`);
          const dataUrl = await global.PdfEngine.resizeImageBlobToDataUrl(
            ch.imageBlobs[i],
            2048,
            0.88
          );
          const pageName = `page-${String(p).padStart(2, '0')}.jpg`;
          const pagePath = `comics/${ch.cartoonId}/${ch.id}/${pageName}`;
          const sha = await createBlob(
            owner,
            repo,
            token,
            dataUrlToBase64(dataUrl)
          );
          treeEntries.push({
            path: pagePath,
            mode: '100644',
            type: 'blob',
            sha
          });
          pagePaths.push(pagePath);
        }
      }

      const publishedChapter = {
        id: ch.id,
        number: Number(ch.number) || targetCartoon.chapters.length + 1,
        title: ch.title,
        description: ch.description || '',
        type: 'images',
        pages: pagePaths,
        pageCount: pagePaths.length,
        createdAt: ch.createdAt || new Date().toISOString()
      };

      const existingIdx = targetCartoon.chapters.findIndex((c) => c.id === ch.id);
      if (existingIdx >= 0) {
        targetCartoon.chapters[existingIdx] = publishedChapter;
      } else {
        targetCartoon.chapters.push(publishedChapter);
      }
      targetCartoon.chapters.sort((a, b) => (a.number || 0) - (b.number || 0));
    }

    // 5. Commit updated data/catalog.json
    catalog.updatedAt = new Date().toISOString();
    report(93, 'Updating data/catalog.json...');
    const catalogJsonStr = JSON.stringify(catalog, null, 2) + '\n';
    const catalogSha = await createBlob(
      owner,
      repo,
      token,
      utf8ToBase64(catalogJsonStr)
    );
    treeEntries.push({
      path: 'data/catalog.json',
      mode: '100644',
      type: 'blob',
      sha: catalogSha
    });

    // 6. Create Git Tree, Commit, and update Branch Ref
    report(96, 'Creating atomic GitHub commit...');
    const newTree = await ghFetch(
      `${GH_API}/repos/${owner}/${repo}/git/trees`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({
          base_tree: baseTreeSha,
          tree: treeEntries
        })
      }
    );

    const summaryParts = [];
    if (localCartoons.length > 0) {
      summaryParts.push(`${localCartoons.length} cartoon(s)`);
    }
    if (localChapters.length > 0) {
      summaryParts.push(`${localChapters.length} chapter(s)`);
    }
    const commitMsg = `Publish ${summaryParts.join(' and ')} via InkPanel Studio`;

    const newCommit = await ghFetch(
      `${GH_API}/repos/${owner}/${repo}/git/commits`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({
          message: commitMsg,
          tree: newTree.sha,
          parents: [latestCommitSha]
        })
      }
    );

    await ghFetch(
      `${GH_API}/repos/${owner}/${repo}/git/refs/heads/${encodeURIComponent(branch)}`,
      token,
      {
        method: 'PATCH',
        body: JSON.stringify({
          sha: newCommit.sha,
          force: false
        })
      }
    );

    report(100, 'Published! Netlify is rebuilding your live site now.');
    return {
      commitSha: newCommit.sha,
      commitUrl: `https://github.com/${owner}/${repo}/commit/${newCommit.sha}`,
      catalog
    };
  }

  function buildExportableCatalog(publishedCatalog, localCartoons, localChapters) {
    const out = JSON.parse(JSON.stringify(publishedCatalog || {
      siteTitle: 'InkPanel',
      siteTagline: 'Illustrated Cartoons & Graphic Chapters',
      cartoons: []
    }));
    if (!Array.isArray(out.cartoons)) out.cartoons = [];

    for (const lc of localCartoons) {
      if (!out.cartoons.some((c) => c.id === lc.id)) {
        out.cartoons.push({
          id: lc.id,
          title: lc.title,
          author: lc.author || 'Creator',
          category: lc.category || 'Other',
          tags: lc.tags || [],
          description: lc.description || '',
          cover: `comics/${lc.id}/cover.jpg`,
          aspectRatio: lc.aspectRatio || '16/9',
          createdAt: lc.createdAt,
          chapters: []
        });
      }
    }

    for (const ch of localChapters) {
      const target = out.cartoons.find((c) => c.id === ch.cartoonId);
      if (!target) continue;
      if (!Array.isArray(target.chapters)) target.chapters = [];
      if (!target.chapters.some((c) => c.id === ch.id)) {
        const entry = {
          id: ch.id,
          number: Number(ch.number) || target.chapters.length + 1,
          title: ch.title,
          description: ch.description || '',
          type: ch.type === 'pdf' ? 'pdf' : 'images',
          pageCount: ch.pageCount || 1,
          createdAt: ch.createdAt
        };
        if (ch.type === 'pdf') {
          entry.pdfUrl = `comics/${ch.cartoonId}/${ch.id}/${ch.fileName || 'chapter.pdf'}`;
        } else {
          entry.pages = Array.from({ length: ch.pageCount || 1 }, (_, i) =>
            `comics/${ch.cartoonId}/${ch.id}/page-${String(i + 1).padStart(2, '0')}.jpg`
          );
        }
        target.chapters.push(entry);
        target.chapters.sort((a, b) => (a.number || 0) - (b.number || 0));
      }
    }

    out.updatedAt = new Date().toISOString();
    return out;
  }

  async function verifyRepoPushAccess({ owner, repo, token }) {
    if (!owner || !repo || !token) {
      throw new Error('Please enter your GitHub Personal Access Token.');
    }
    const data = await ghFetch(
      `${GH_API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
      token
    );
    if (!data.permissions || data.permissions.push !== true) {
      throw new Error(
        `This token does not have write (Contents: Read & Write) permission on ${owner}/${repo}.`
      );
    }
    return {
      fullName: data.full_name,
      defaultBranch: data.default_branch || 'main'
    };
  }

  global.GitHubPublisher = {
    verifyRepoPushAccess,
    publishDraftsToGitHub,
    buildExportableCatalog
  };
})(window);
