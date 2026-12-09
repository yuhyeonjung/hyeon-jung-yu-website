const ownerId = 302076548;
const repository = '/repos/yuhyeonjung/hyeon-jung-yu-website';
const branchRef = '/git/ref/heads/main';
const pages = {
  index: 'Home',
  profile: 'Profile',
  research: 'Research Interests',
  work: 'Ongoing Work',
  publications: 'Publications & Presentations',
  etc: 'Etc',
};
const fileTypes = new Map([
  ['image/jpeg', 'jpg'], ['image/png', 'png'], ['image/webp', 'webp'],
  ['image/gif', 'gif'], ['image/avif', 'avif'],
]);
const maxImageBytes = 10 * 1024 * 1024;
const ownerForm = document.querySelector('#owner-form');
const ownerToken = document.querySelector('#owner-token');
const editorForm = document.querySelector('#editor-form');
const pageSelect = document.querySelector('#page-select');
const editorContent = document.querySelector('#editor-content');
const publish = document.querySelector('#publish');
const signOut = document.querySelector('#sign-out');
const status = document.querySelector('#editor-status');
let session;

function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

function announce(message, error = false) {
  status.textContent = message;
  status.toggleAttribute('data-error', error);
}

async function github(token, path, method = 'GET', body) {
  const response = await fetch('https://api.github.com' + path, {
    method,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: 'Bearer ' + token,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
    redirect: 'error',
  });
  if (!response.ok) {
    if (response.status === 401) throw new Error('토큰이 만료되었거나 올바르지 않습니다.');
    if ([403, 404].includes(response.status)) {
      throw new Error('GitHub에서 접근을 허용하지 않았습니다. 이 저장소와 Contents 권한을 확인해 주세요.');
    }
    throw new Error('GitHub 요청을 완료하지 못했습니다 (' + response.status + ').');
  }
  return response.json();
}

function preparedSession(token, base, tree) {
  return { token, base, tree, documents: new Map(), dirty: new Set(), images: new Map(), busy: false, preparing: 0 };
}

async function pageDocument(current, key) {
  if (!current.documents.has(key)) {
    const request = github(current.token, repository + '/contents/' + key + '.html?ref=' + current.base)
      .then((result) => {
        const bytes = Uint8Array.from(atob(result.content.replace(/\s+/g, '')), (char) => char.charCodeAt(0));
        return new DOMParser().parseFromString(new TextDecoder().decode(bytes), 'text/html');
      })
      .catch((error) => {
        current.documents.delete(key);
        throw error;
      });
    current.documents.set(key, request);
  }
  return current.documents.get(key);
}

function dirty(key) {
  session.dirty.add(key);
  updatePublishButton();
}

function updatePublishButton() {
  publish.disabled = !session?.dirty.size || session.busy || session.preparing > 0;
}

function labelledInput(label, value, multiline = false) {
  const wrapper = node('label', 'editor-field');
  const input = node(multiline ? 'textarea' : 'input');
  input.value = value;
  wrapper.append(node('span', '', label), input);
  return { wrapper, input };
}

function refreshOptionalLink(element) {
  if (element.hasAttribute('data-hide-empty')) {
    element.hidden = !element.getAttribute('href') || !element.textContent.trim();
  }
}

function safeLink(value) {
  if (!value) return '';
  const parsed = new URL(value, window.location.href);
  if (parsed.protocol === 'https:' || parsed.protocol === 'mailto:' ||
      (parsed.origin === window.location.origin && parsed.protocol === 'http:')) return value;
  throw new Error('HTTPS, 이메일 또는 사이트 내부 링크를 입력해 주세요.');
}

function editText(element, key, label, multiline) {
  const { wrapper, input } = labelledInput(label, element.textContent.trim(), multiline);
  input.addEventListener('input', () => {
    element.textContent = input.value;
    refreshOptionalLink(element);
    dirty(key);
  });
  return wrapper;
}

const dateFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });

function editDate(element, key) {
  const { wrapper, input } = labelledInput(element.dataset.editDate, '');
  const sortOnly = element.hasAttribute('data-edit-item');
  const displayLabel = element.dataset.editText;
  const display = displayLabel ? editText(element, key, displayLabel, false) : null;
  input.type = 'date';
  input.value = element.dataset.sortDate || '';
  const currentDate = element.dataset.sortDate;
  const hint = node('small', '', currentDate === 'present' ? '현재 진행 중' : '현재 정렬 기준 ' + currentDate);
  if (currentDate && !input.value) {
    wrapper.append(hint);
  }
  input.addEventListener('change', () => {
    const previous = element.dataset.sortDate || '';
    const previousDate = new Date(previous);
    const wasFormatted = /^\d{4}-\d{2}-\d{2}$/.test(previous) &&
      !Number.isNaN(previousDate.getTime()) && element.textContent === dateFormat.format(previousDate);
    element.dataset.sortDate = input.value;
    if (!sortOnly && (!display || !element.textContent.trim() || wasFormatted)) {
      element.textContent = input.value ? dateFormat.format(input.valueAsDate) : '';
      if (display) display.querySelector('input').value = element.textContent;
    }
    if (element.hasAttribute('data-hide-empty-date')) element.hidden = !input.value;
    hint.hidden = true;
    dirty(key);
  });
  return display ? [wrapper, display] : [wrapper];
}

function editLink(element, key) {
  const { wrapper, input } = labelledInput(element.dataset.editUrl, element.getAttribute('href') || '');
  input.addEventListener('input', () => {
    try {
      const url = safeLink(input.value.trim());
      if (url) element.setAttribute('href', url);
      else element.removeAttribute('href');
      input.setCustomValidity('');
      refreshOptionalLink(element);
      dirty(key);
    } catch (error) {
      input.setCustomValidity(error.message);
      input.reportValidity();
    }
  });
  return wrapper;
}

async function imagePath(file) {
  const extension = fileTypes.get(file.type);
  if (!extension || file.size > maxImageBytes) throw new Error('10 MB 이하의 JPG, PNG, WebP, GIF 또는 AVIF 파일을 선택해 주세요.');
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('이미지를 읽지 못했습니다. 올바른 이미지 파일을 선택해 주세요.');
  }
  bitmap.close();
  const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  const name = Array.from(new Uint8Array(hash), (value) => value.toString(16).padStart(2, '0')).join('').slice(0, 24);
  return 'assets/uploads/' + name + '.' + extension;
}

function editMedia(figure, key) {
  const image = figure.querySelector('img');
  const fieldset = node('fieldset', 'editor-media');
  const preview = node('img');
  preview.alt = '';
  const { wrapper, input } = labelledInput('이미지 설명', image.getAttribute('alt') || '');
  const chooser = labelledInput('이미지 파일', '');
  chooser.input.type = 'file';
  chooser.input.accept = [...fileTypes.keys()].join(',');
  const remove = node('button', 'button', '그림 제거');
  remove.type = 'button';

  function updatePreview() {
    const src = image.getAttribute('src');
    preview.hidden = !src;
    remove.hidden = !src;
    if (src) preview.src = session.images.get(src)?.preview || src;
    else preview.removeAttribute('src');
  }

  input.addEventListener('input', () => {
    image.alt = input.value;
    dirty(key);
  });

  chooser.input.addEventListener('change', async () => {
    const file = chooser.input.files[0];
    if (!file) return;
    const current = session;
    current.preparing += 1;
    updatePublishButton();
    try {
      chooser.input.disabled = true;
      const path = await imagePath(file);
      if (session !== current || !chooser.input.isConnected) return;
      if (!current.images.has(path)) current.images.set(path, { file, preview: URL.createObjectURL(file) });
      image.setAttribute('src', path);
      image.hidden = false;
      figure.hidden = false;
      updatePreview();
      dirty(key);
      announce('그림을 준비했습니다. 저장 및 게시를 누르면 사이트에 반영됩니다.');
    } catch (error) {
      if (session === current) announce(error.message, true);
    } finally {
      current.preparing -= 1;
      updatePublishButton();
      chooser.input.disabled = false;
      chooser.input.value = '';
    }
  });

  remove.addEventListener('click', () => {
    image.removeAttribute('src');
    image.hidden = true;
    if (figure.hasAttribute('data-optional')) figure.hidden = true;
    updatePreview();
    dirty(key);
  });
  fieldset.append(node('legend', '', figure.dataset.editMedia), preview, chooser.wrapper, wrapper, remove);
  updatePreview();
  return fieldset;
}

function appendFields(container, entry, key) {
  const fields = [...entry.querySelectorAll('[data-edit-text], [data-edit-detail], [data-edit-url], [data-edit-media], [data-edit-date]')];
  if (entry.hasAttribute('data-edit-date')) fields.unshift(entry);
  for (const field of fields) {
    if (field.hasAttribute('data-edit-media')) {
      container.append(editMedia(field, key));
      continue;
    }
    if (field.hasAttribute('data-edit-date')) {
      container.append(...editDate(field, key));
      continue;
    }
    const label = field.dataset.editText || field.dataset.editDetail;
    if (label) container.append(editText(field, key, label, field.hasAttribute('data-edit-detail')));
    if (field.hasAttribute('data-edit-url')) container.append(editLink(field, key));
  }
}

function listEditor(list, key) {
  const title = list.dataset.editRepeat;
  const panel = node('section', 'editor-panel');
  const entries = node('div');
  const add = node('button', 'button', '항목 추가');
  add.type = 'button';
  const template = list.querySelector(':scope > template');

  function displayItem(item, isNew = false) {
    const section = node('details', 'editor-item');
    section.open = isNew;
    section.append(node('summary', '', item.querySelector('h2, h3')?.textContent.trim() || '새 항목'));
    appendFields(section, item, key);
    const remove = node('button', 'button', '항목 삭제');
    remove.type = 'button';
    remove.addEventListener('click', () => {
      item.remove();
      section.remove();
      dirty(key);
    });
    section.append(remove);
    entries.append(section);
  }

  for (const item of list.querySelectorAll(':scope > [data-edit-item]')) displayItem(item);
  add.addEventListener('click', () => {
    const item = template.content.firstElementChild.cloneNode(true);
    list.insertBefore(item, template);
    displayItem(item, true);
    dirty(key);
  });
  panel.append(node('h2', '', title));
  if (list.hasAttribute('data-sort-by-date')) {
    panel.append(node('p', '', '게시하면 날짜가 최신인 항목부터 표시됩니다.'));
  }
  panel.append(entries, add);
  return panel;
}

async function showPage() {
  const key = pageSelect.value;
  const current = session;
  editorContent.replaceChildren(node('p', '', '페이지를 불러오는 중입니다.'));
  try {
    const source = await pageDocument(current, key);
    if (current !== session || pageSelect.value !== key) return;
    const panels = [];
    for (const section of source.querySelectorAll('[data-edit-group], [data-edit-repeat]')) {
      if (section.hasAttribute('data-edit-repeat')) {
        panels.push(listEditor(section, key));
      } else {
        const panel = node('section', 'editor-panel');
        panel.append(node('h2', '', section.dataset.editGroup));
        appendFields(panel, section, key);
        panels.push(panel);
      }
    }
    editorContent.replaceChildren(...panels);
  } catch (error) {
    if (current === session) {
      editorContent.replaceChildren();
      announce(error.message, true);
    }
  }
}

function publicCopy(item) {
  item.removeAttribute('data-edit-item');
  const edits = ['data-edit-text', 'data-edit-detail', 'data-edit-url', 'data-edit-date', 'data-sort-date', 'data-hide-empty-date'];
  for (const child of [item, ...item.querySelectorAll(edits.map((name) => '[' + name + ']').join(','))]) {
    for (const name of edits) child.removeAttribute(name);
  }
  return item;
}

async function mirrorHomeLists(current) {
  const mirrorTopics = current.dirty.has('research');
  const mirrorPapers = current.dirty.has('publications');
  if (!mirrorTopics && !mirrorPapers) return;

  const home = await pageDocument(current, 'index');
  if (mirrorTopics) {
    const research = await pageDocument(current, 'research');
    const cards = [...research.querySelectorAll('.topic-grid > [data-edit-item]')].map((original) => {
      const card = publicCopy(original.cloneNode(true));
      card.querySelector('.entry-figure').remove();
      return card;
    });
    home.querySelector('.interest-grid').replaceChildren(...cards);
  }
  if (mirrorPapers) {
    const publications = await pageDocument(current, 'publications');
    const papers = [...publications.querySelectorAll('#publications [data-edit-item]')].slice(0, 2).map((original) => {
      const paper = publicCopy(original.cloneNode(true));
      paper.querySelector('.publication-authors').remove();
      return paper;
    });
    home.querySelector('.home-pubs .detail-list').replaceChildren(...papers);
  }
  current.dirty.add('index');
}

async function encode(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.toBase64) return bytes.toBase64();
  let binary = '';
  const limit = 8192;
  for (let i = 0; i < bytes.length; i += limit) {
    binary += String.fromCharCode(...bytes.subarray(i, i + limit));
  }
  return btoa(binary);
}

function sortDatedLists(page) {
  for (const list of page.querySelectorAll('[data-sort-by-date]')) {
    const template = list.querySelector(':scope > template');
    const entries = [...list.querySelectorAll(':scope > [data-edit-item]')].map((item) => ({
      item,
      date: item.dataset.sortDate || item.querySelector('[data-sort-date]')?.dataset.sortDate || '',
    }));
    const sorted = [...entries].sort((a, b) => b.date.localeCompare(a.date));
    if (sorted.every((entry, index) => entry === entries[index])) continue;
    for (const { item } of sorted) list.insertBefore(item, template);
  }
}

async function publishChanges(current) {
  const head = await github(current.token, repository + branchRef);
  if (head.object.sha !== current.base) {
    throw new Error('다른 변경사항이 먼저 게시되었습니다. 편집 화면을 다시 열어 최신 내용을 불러온 뒤 수정해 주세요.');
  }
  for (const key of current.dirty) sortDatedLists(await pageDocument(current, key));
  await mirrorHomeLists(current);
  const updated = await Promise.all([...current.dirty].map(async (key) => {
    const page = await pageDocument(current, key);
    return {
      path: key + '.html',
      mode: '100644',
      type: 'blob',
      content: '<!doctype html>\n' + page.documentElement.outerHTML + '\n',
    };
  }));
  const images = [];
  for (const [path, image] of current.images) {
    if (image.published) continue;
    if (!updated.some((file) => file.content.includes('src="' + path + '"'))) continue;
    const blob = await github(current.token, repository + '/git/blobs', 'POST', {
      content: await encode(image.file), encoding: 'base64',
    });
    images.push({ path, sha: blob.sha, mode: '100644', type: 'blob' });
  }
  const tree = await github(current.token, repository + '/git/trees', 'POST', {
    base_tree: current.tree,
    tree: [...updated, ...images],
  });
  const commit = await github(current.token, repository + '/git/commits', 'POST', {
    message: 'Update website content',
    tree: tree.sha,
    parents: [current.base],
  });
  try {
    await github(current.token, repository + '/git/refs/heads/main', 'PATCH', { sha: commit.sha, force: false });
  } catch (error) {
    const saved = await github(current.token, repository + branchRef).catch(() => null);
    if (saved?.object.sha !== commit.sha) throw error;
  }
  current.base = commit.sha;
  current.tree = tree.sha;
  for (const image of images) current.images.get(image.path).published = true;
  current.dirty.clear();
}

for (const [key, title] of Object.entries(pages)) {
  const option = node('option', '', title);
  option.value = key;
  pageSelect.append(option);
}
const requested = new URLSearchParams(window.location.search).get('page');
pageSelect.value = Object.hasOwn(pages, requested) ? requested : 'profile';

ownerForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = ownerForm.querySelector('button');
  const token = ownerToken.value.trim();
  if (!token) return;
  ownerToken.value = '';
  button.disabled = true;
  announce('소유자 권한을 확인하고 있습니다.');
  try {
    const user = await github(token, '/user');
    if (user.id !== ownerId) throw new Error('이 사이트의 소유자 계정으로 발급한 토큰이 필요합니다.');
    const repo = await github(token, repository);
    if (repo.owner.id !== ownerId || !repo.permissions?.push) throw new Error('이 저장소에 쓰기 권한이 필요합니다.');
    const ref = await github(token, repository + branchRef);
    const commit = await github(token, repository + '/git/commits/' + ref.object.sha);
    session = preparedSession(token, ref.object.sha, commit.tree.sha);
    ownerForm.hidden = true;
    editorForm.hidden = false;
    editorForm.querySelector('.editor-toolbar').append(status);
    announce('소유자 권한을 확인했습니다.');
    await showPage();
  } catch (error) {
    announce(error.message, true);
  } finally {
    button.disabled = false;
  }
});

pageSelect.addEventListener('change', showPage);

editorForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const current = session;
  if (!current || current.busy || current.preparing || !current.dirty.size) return;
  current.busy = true;
  editorContent.inert = true;
  pageSelect.disabled = true;
  signOut.disabled = true;
  publish.disabled = true;
  announce('변경사항을 GitHub에 저장하고 있습니다.');
  try {
    await publishChanges(current);
    announce('GitHub에 저장했습니다. 공개 홈페이지에는 Pages 배포가 끝나면 반영됩니다.');
  } catch (error) {
    announce(error.message, true);
  } finally {
    current.busy = false;
    editorContent.inert = false;
    pageSelect.disabled = false;
    signOut.disabled = false;
    updatePublishButton();
  }
});

signOut.addEventListener('click', () => {
  if (session.dirty.size && !window.confirm('저장하지 않은 변경사항을 지우고 편집을 닫을까요?')) return;
  for (const image of session.images.values()) URL.revokeObjectURL(image.preview);
  session = null;
  editorForm.hidden = true;
  publish.disabled = true;
  editorContent.replaceChildren();
  ownerForm.hidden = false;
  ownerForm.after(status);
  announce('편집을 닫았습니다.');
});

window.addEventListener('beforeunload', (event) => {
  if (!session?.dirty.size) return;
  event.preventDefault();
});
