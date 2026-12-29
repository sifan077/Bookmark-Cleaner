let duplicateBookmarks = [];
let selectedBookmarks = new Set();
let bookmarkPathMap = new Map();

document.addEventListener('DOMContentLoaded', () => {
  const scanBtn = document.getElementById('scanBtn');
  const cleanBtn = document.getElementById('cleanBtn');
  const selectAll = document.getElementById('selectAll');

  scanBtn.addEventListener('click', scanDuplicates);
  cleanBtn.addEventListener('click', cleanDuplicates);
  selectAll.addEventListener('change', toggleSelectAll);
});

async function scanDuplicates() {
  const statusEl = document.getElementById('status');
  const resultEl = document.getElementById('resultList');
  const scanBtn = document.getElementById('scanBtn');
  const cleanBtn = document.getElementById('cleanBtn');
  const selectSection = document.getElementById('selectSection');

  statusEl.textContent = '正在扫描...';
  scanBtn.disabled = true;
  cleanBtn.disabled = true;
  resultEl.innerHTML = '';
  selectSection.style.display = 'none';
  selectedBookmarks.clear();

  try {
    const stats = await getBookmarkStats();
    displayStats(stats);

    const bookmarks = await getAllBookmarks();
    duplicateBookmarks = findDuplicates(bookmarks);

    if (duplicateBookmarks.length === 0) {
      statusEl.textContent = '扫描完成：未发现重复书签';
      resultEl.innerHTML = '<div class="no-duplicates">没有重复的书签</div>';
    } else {
      statusEl.textContent = `扫描完成：发现 ${duplicateBookmarks.length} 组重复书签`;
      displayResults(duplicateBookmarks);
      selectSection.style.display = 'flex';
      cleanBtn.disabled = true;
    }
  } catch (error) {
    statusEl.textContent = '扫描失败：' + error.message;
    console.error(error);
    scanBtn.disabled = false;
    return false;
  }

  scanBtn.disabled = false;
  return true;
}

async function getBookmarkStats() {
  return new Promise((resolve, reject) => {
    chrome.bookmarks.getTree((bookmarkTree) => {
      if (chrome.runtime.lastError) {
        reject(chrome.runtime.lastError);
      } else {
        let totalBookmarks = 0;
        let totalFolders = 0;
        const pathMap = new Map();

        function traverse(nodes, path) {
          for (const node of nodes) {
            const currentPath = path ? `${path} / ${node.title}` : node.title;
            pathMap.set(node.id, currentPath);

            if (node.url) {
              totalBookmarks++;
            } else if (node.children) {
              totalFolders++;
              traverse(node.children, currentPath);
            }
          }
        }

        traverse(bookmarkTree, '');
        bookmarkPathMap = pathMap;

        resolve({
          totalBookmarks,
          totalFolders,
          duplicateGroups: 0
        });
      }
    });
  });
}

function displayStats(stats) {
  document.getElementById('totalBookmarks').textContent = stats.totalBookmarks;
  document.getElementById('totalFolders').textContent = stats.totalFolders;
  document.getElementById('duplicateGroups').textContent = stats.duplicateGroups;
  document.getElementById('selectedToDelete').textContent = '0';
}

async function getAllBookmarks() {
  return new Promise((resolve, reject) => {
    chrome.bookmarks.getTree((bookmarkTree) => {
      if (chrome.runtime.lastError) {
        reject(chrome.runtime.lastError);
      } else {
        const bookmarks = [];
        traverseBookmarks(bookmarkTree, bookmarks, null);
        resolve(bookmarks);
      }
    });
  });
}

function traverseBookmarks(nodes, bookmarks, parentId = null) {
  for (const node of nodes) {
    if (node.url) {
      bookmarks.push({
        id: node.id,
        title: node.title,
        url: node.url,
        dateAdded: node.dateAdded,
        path: bookmarkPathMap.get(node.id) || '未知文件夹',
        parentId: parentId
      });
    }
    if (node.children) {
      traverseBookmarks(node.children, bookmarks, node.id);
    }
  }
}

function findDuplicates(bookmarks) {
  const urlMap = new Map();

  for (const bookmark of bookmarks) {
    const normalizedUrl = normalizeUrl(bookmark.url);
    if (!urlMap.has(normalizedUrl)) {
      urlMap.set(normalizedUrl, []);
    }
    urlMap.get(normalizedUrl).push(bookmark);
  }

  const duplicates = [];
  for (const [url, items] of urlMap) {
    if (items.length > 1) {
      duplicates.push({
        url: items[0].url,
        items: items.sort((a, b) => a.dateAdded - b.dateAdded)
      });
    }
  }

  return duplicates;
}

function normalizeUrl(url) {
  try {
    let normalized = url.trim().toLowerCase();
    normalized = normalized.replace(/^https?:\/\//, '');
    normalized = normalized.replace(/\/$/, '');
    return normalized;
  } catch (error) {
    return url;
  }
}

function displayResults(duplicates) {
  const resultEl = document.getElementById('resultList');
  const stats = {
    totalBookmarks: parseInt(document.getElementById('totalBookmarks').textContent),
    totalFolders: parseInt(document.getElementById('totalFolders').textContent),
    duplicateGroups: duplicates.length
  };
  document.getElementById('duplicateGroups').textContent = stats.duplicateGroups;

  duplicates.forEach((group, index) => {
    const groupDiv = document.createElement('div');
    groupDiv.className = 'duplicate-group';

    const titleDiv = document.createElement('div');
    titleDiv.className = 'duplicate-title';
    titleDiv.textContent = `重复组 ${index + 1}: ${group.items.length} 个重复项`;
    groupDiv.appendChild(titleDiv);

    group.items.forEach((item, itemIndex) => {
      const itemDiv = document.createElement('div');
      itemDiv.className = 'duplicate-item';
      itemDiv.dataset.id = item.id;

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.id = item.id;
      checkbox.disabled = itemIndex === 0;
      checkbox.addEventListener('change', (e) => toggleBookmarkSelection(item.id, e.target));

      const contentDiv = document.createElement('div');
      contentDiv.className = 'duplicate-item-content';

      const titleDiv = document.createElement('div');
      titleDiv.className = 'duplicate-item-title';
      titleDiv.textContent = item.title || '(无标题)';
      contentDiv.appendChild(titleDiv);

      const folderDiv = document.createElement('div');
      folderDiv.className = 'duplicate-item-folder';
      folderDiv.textContent = item.path;
      contentDiv.appendChild(folderDiv);

      const urlDiv = document.createElement('div');
      urlDiv.className = 'duplicate-item-url';
      urlDiv.textContent = item.url;
      contentDiv.appendChild(urlDiv);

      itemDiv.appendChild(checkbox);
      itemDiv.appendChild(contentDiv);
      groupDiv.appendChild(itemDiv);
    });

    resultEl.appendChild(groupDiv);
  });
}

function toggleBookmarkSelection(id, checkbox) {
  const itemDiv = checkbox.closest('.duplicate-item');
  
  if (checkbox.checked) {
    selectedBookmarks.add(String(id));
    itemDiv.classList.add('selected');
  } else {
    selectedBookmarks.delete(String(id));
    itemDiv.classList.remove('selected');
  }

  document.getElementById('selectedToDelete').textContent = selectedBookmarks.size;
  document.getElementById('cleanBtn').disabled = selectedBookmarks.size === 0;
  
  updateSelectAllCheckbox();
}

function toggleSelectAll(e) {
  const checkboxes = document.querySelectorAll('.duplicate-item input[type="checkbox"]:not(:disabled)');
  
  checkboxes.forEach(checkbox => {
    const id = checkbox.id;
    checkbox.checked = e.target.checked;
    
    const itemDiv = checkbox.closest('.duplicate-item');
    if (e.target.checked) {
      selectedBookmarks.add(id);
      itemDiv.classList.add('selected');
    } else {
      selectedBookmarks.delete(id);
      itemDiv.classList.remove('selected');
    }
  });

  document.getElementById('selectedToDelete').textContent = selectedBookmarks.size;
  document.getElementById('cleanBtn').disabled = selectedBookmarks.size === 0;
}

function updateSelectAllCheckbox() {
  const selectAll = document.getElementById('selectAll');
  const checkboxes = document.querySelectorAll('.duplicate-item input[type="checkbox"]:not(:disabled)');
  
  if (checkboxes.length === 0) {
    selectAll.checked = false;
    return;
  }

  const allChecked = Array.from(checkboxes).every(cb => cb.checked);
  selectAll.checked = allChecked;
}

async function cleanDuplicates() {
  const statusEl = document.getElementById('status');
  const cleanBtn = document.getElementById('cleanBtn');

  if (selectedBookmarks.size === 0) {
    return;
  }

  const confirmed = await showConfirmDialog(
    `确定要删除选中的 <strong>${selectedBookmarks.size}</strong> 个重复书签吗？<br><br>只会删除因本次操作变空的上级文件夹。`
  );
  if (!confirmed) {
    return;
  }

  statusEl.textContent = '正在清理...';
  cleanBtn.disabled = true;

  try {
    const selectedIds = [...selectedBookmarks];
    // 删除前记录所选书签的上级文件夹，清理时只检查这些文件夹。
    const ancestorFolders = await getAncestorFolders(selectedIds);
    let deletedCount = 0;
    const failedIds = [];

    for (const id of selectedIds) {
      try {
        await removeBookmark(id);
        deletedCount++;
      } catch (err) {
        console.warn(`删除书签 ${id} 失败:`, err.message);
        failedIds.push(id);
      }
    }

    const folderResult = await removeNewlyEmptyFolders(ancestorFolders);
    const failedCount = failedIds.length + folderResult.failedIds.length;
    let message = `清理完成：已删除 ${deletedCount} 个重复书签`;
    if (folderResult.deletedCount > 0) {
      message += `，${folderResult.deletedCount} 个因此变空的文件夹`;
    }

    if (failedCount > 0) {
      message += `；${failedIds.length} 个书签、${folderResult.failedIds.length} 个文件夹删除失败，已重新扫描，请检查并重试`;
    }

    // 重新读取真实书签状态，避免部分失败时显示成全部清理成功。
    const scanSucceeded = await scanDuplicates();
    statusEl.textContent = scanSucceeded
      ? message
      : `${message}；但刷新扫描失败，请重新扫描确认当前状态`;
  } catch (error) {
    statusEl.textContent = '清理失败：' + error.message;
    console.error(error);
  } finally {
    cleanBtn.disabled = selectedBookmarks.size === 0;
  }
}

function removeBookmark(id) {
  return new Promise((resolve, reject) => {
    chrome.bookmarks.remove(id, () => {
      if (chrome.runtime.lastError) {
        reject(chrome.runtime.lastError);
      } else {
        resolve();
      }
    });
  });
}

function getAncestorFolders(bookmarkIds) {
  return new Promise((resolve, reject) => {
    chrome.bookmarks.getTree((bookmarkTree) => {
      if (chrome.runtime.lastError) {
        reject(chrome.runtime.lastError);
        return;
      }

      const parentById = new Map();
      const depthById = new Map();
      const folderIds = new Set();

      function traverse(nodes, parentId = null, depth = 0) {
        for (const node of nodes) {
          parentById.set(node.id, parentId);
          depthById.set(node.id, depth);
          if (!node.url) {
            folderIds.add(node.id);
          }
          if (node.children) {
            traverse(node.children, node.id, depth + 1);
          }
        }
      }

      traverse(bookmarkTree);
      const ancestors = new Set();
      for (const bookmarkId of bookmarkIds) {
        let parentId = parentById.get(String(bookmarkId));
        while (parentId !== null && parentId !== undefined) {
          // Chrome 根文件夹位于树的第一层，不删除根文件夹本身。
          if (folderIds.has(parentId) && depthById.get(parentId) > 1) {
            ancestors.add(parentId);
          }
          parentId = parentById.get(parentId);
        }
      }

      resolve([...ancestors].sort((a, b) => depthById.get(b) - depthById.get(a)));
    });
  });
}

async function removeNewlyEmptyFolders(folderIds) {
  let deletedCount = 0;
  const failedIds = [];

  // 从最深层向上检查，父文件夹只会在其子文件夹删除后变空。
  for (const folderId of folderIds) {
    try {
      const children = await getFolderChildren(folderId);
      if (children.length === 0) {
        await removeFolder(folderId);
        deletedCount++;
      }
    } catch (error) {
      console.warn(`删除空文件夹 ${folderId} 失败:`, error.message);
      failedIds.push(folderId);
    }
  }

  return { deletedCount, failedIds };
}

function getFolderChildren(id) {
  return new Promise((resolve, reject) => {
    chrome.bookmarks.getChildren(id, (children) => {
      if (chrome.runtime.lastError) {
        reject(chrome.runtime.lastError);
      } else {
        resolve(children);
      }
    });
  });
}

function showConfirmDialog(message) {
  return new Promise((resolve) => {
    const modal = document.getElementById('confirmModal');
    const msgEl = document.getElementById('confirmMessage');
    const cancelBtn = document.getElementById('confirmCancel');
    const okBtn = document.getElementById('confirmOk');

    msgEl.innerHTML = message;
    modal.style.display = 'flex';

    function cleanup() {
      modal.style.display = 'none';
      cancelBtn.removeEventListener('click', onCancel);
      okBtn.removeEventListener('click', onOk);
    }

    function onCancel() {
      cleanup();
      resolve(false);
    }

    function onOk() {
      cleanup();
      resolve(true);
    }

    cancelBtn.addEventListener('click', onCancel);
    okBtn.addEventListener('click', onOk);
  });
}

function removeFolder(id) {
  return new Promise((resolve, reject) => {
    chrome.bookmarks.removeTree(id, () => {
      if (chrome.runtime.lastError) {
        reject(chrome.runtime.lastError);
      } else {
        resolve();
      }
    });
  });
}