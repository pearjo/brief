// === Floating Formatting Toolbar ===

var activeField = null;
var toolbar = null;

function createToolbar() {
  var slot = document.getElementById('header-toolbar-slot');
  if (!slot) return;

  toolbar = document.createElement('div');
  toolbar.className = 'formatting-toolbar';
  toolbar.innerHTML =
    '<button type="button" class="toolbar-btn" data-action="bold" title="Fett"><b>B</b></button>' +
    '<button type="button" class="toolbar-btn" data-action="italic" title="Kursiv"><i>I</i></button>' +
    '<button type="button" class="toolbar-btn" data-action="underline" title="Unterstrichen"><u>U</u></button>' +
    '<button type="button" class="toolbar-btn" data-action="smallcaps" title="Kapitälchen" style="font-variant:small-caps">Sc</button>' +
    '<button type="button" class="toolbar-btn" data-action="list" title="Aufzählung">&#8226; Liste</button>';
  slot.appendChild(toolbar);

  toolbar.addEventListener('mousedown', function (e) {
    e.preventDefault();
  });

  toolbar.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-action]');
    if (!btn || !activeField) return;

    var action = btn.getAttribute('data-action');
    switch (action) {
      case 'bold':      insertLatex('\\textbf{', '}'); break;
      case 'italic':    insertLatex('\\textit{', '}'); break;
      case 'underline': insertLatex('\\underline{', '}'); break;
      case 'smallcaps': insertLatex('\\textsc{', '}'); break;
      case 'list':      insertLatexList(); break;
    }
  });
}

// === LaTeX Insertion ===

function insertLatex(before, after) {
  if (!activeField) return;
  var ta = activeField;
  var start = ta.selectionStart;
  var end = ta.selectionEnd;
  var selected = ta.value.substring(start, end);
  var replacement = before + selected + after;

  ta.focus();
  if (!document.execCommand('insertText', false, replacement)) {
    ta.value = ta.value.substring(0, start) + replacement + ta.value.substring(end);
  }

  if (selected.length === 0) {
    var cursorPos = start + before.length;
    ta.setSelectionRange(cursorPos, cursorPos);
  } else {
    ta.setSelectionRange(start, start + replacement.length);
  }
}

function insertLatexList() {
  if (!activeField) return;
  var ta = activeField;
  var start = ta.selectionStart;
  var end = ta.selectionEnd;
  var selected = ta.value.substring(start, end);

  var items;
  if (selected.trim()) {
    items = selected.split('\n').map(function (line) { return '  \\item ' + line.trim(); }).join('\n');
  } else {
    items = '  \\item ';
  }

  var replacement = '\\begin{itemize}\n' + items + '\n\\end{itemize}';

  ta.focus();
  if (!document.execCommand('insertText', false, replacement)) {
    ta.value = ta.value.substring(0, start) + replacement + ta.value.substring(end);
  }

  if (!selected.trim()) {
    var cursorPos = start + '\\begin{itemize}\n  \\item '.length;
    ta.setSelectionRange(cursorPos, cursorPos);
  }
}

function insertLineBreak() {
  if (!activeField) return;
  var ta = activeField;
  var pos = ta.selectionStart;
  var text = ' \\\\\n';

  ta.focus();
  if (!document.execCommand('insertText', false, text)) {
    ta.value = ta.value.substring(0, pos) + text + ta.value.substring(ta.selectionEnd);
  }

  var newPos = pos + text.length;
  ta.setSelectionRange(newPos, newPos);
}

// === Init ===

document.addEventListener('DOMContentLoaded', function () {
  createToolbar();

  // Track focus on all text inputs and textareas in the form
  var form = document.getElementById('letter-form');
  if (form) {
    var fields = form.querySelectorAll('input[type="text"], input[type="email"], textarea');
    fields.forEach(function (field) {
      field.addEventListener('focus', function () {
        activeField = this;
      });
    });
  }

  // === Enclosures Toggle ===
  var toggle = document.getElementById('enclosures-toggle');
  var wrapper = document.getElementById('enclosures-wrapper');
  if (toggle && wrapper) {
    toggle.addEventListener('change', function () {
      wrapper.style.display = this.checked ? '' : 'none';
    });
  }

  // === Author Selector ===
  var authorSelect = document.getElementById('author-select');
  var btnSaveAuthor = document.getElementById('btn-save-author');
  var btnDeleteAuthor = document.getElementById('btn-delete-author');

  if (authorSelect) {
    authorSelect.addEventListener('change', function () {
      var opt = this.options[this.selectedIndex];
      if (this.value) {
        document.getElementById('fromname').value = opt.dataset.fromname || '';
        document.getElementById('fromaddress').value = opt.dataset.fromaddress || '';
        document.getElementById('fromphone').value = opt.dataset.fromphone || '';
        document.getElementById('fromemail').value = opt.dataset.fromemail || '';
        btnDeleteAuthor.style.display = '';
      } else {
        btnDeleteAuthor.style.display = 'none';
      }
    });
  }

  if (btnSaveAuthor) {
    btnSaveAuthor.addEventListener('click', saveAuthor);
  }

  if (btnDeleteAuthor) {
    btnDeleteAuthor.addEventListener('click', deleteAuthor);
  }

  // === Attachment Upload ===
  var attachInput = document.getElementById('attachment-input');
  if (attachInput) {
    attachInput.addEventListener('change', uploadAttachments);
  }

  // === Button Handlers ===
  var btnSave = document.getElementById('btn-save');
  if (btnSave) btnSave.addEventListener('click', saveLetter);

  var btnPreview = document.getElementById('btn-preview');
  if (btnPreview) btnPreview.addEventListener('click', previewPdf);

  var btnDownload = document.getElementById('btn-download');
  if (btnDownload) btnDownload.addEventListener('click', downloadPdf);
});

// === Form Data ===

function getFormData() {
  var form = document.getElementById('letter-form');
  var data = new FormData(form);
  if (!document.getElementById('enclosures-toggle').checked) {
    data.set('enclosures', '');
  }
  return data;
}

// === Status Messages ===

function showStatus(message, type) {
  var el = document.getElementById('status-message');
  el.textContent = message;
  el.className = 'status-message ' + type;
  el.style.display = 'block';

  clearTimeout(el._timeout);
  el._timeout = setTimeout(function () {
    el.style.display = 'none';
  }, 4000);
}

// === Save Letter ===

async function saveLetter() {
  var data = getFormData();

  try {
    var url, method;
    if (window.letterId) {
      url = '/letters/' + window.letterId;
      method = 'PUT';
    } else {
      url = '/letters';
      method = 'POST';
    }

    var params = new URLSearchParams(data);
    var resp = await fetch(url, {
      method: method,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString()
    });

    if (!resp.ok) throw new Error('Speichern fehlgeschlagen');

    var letter = await resp.json();

    if (!window.letterId) {
      window.letterId = letter.id;
      history.replaceState(null, '', '/letters/' + letter.id);
    }

    showStatus('Brief gespeichert', 'success');
  } catch (e) {
    showStatus('Fehler: ' + e.message, 'error');
  }
}

// === Author Management ===

async function saveAuthor() {
  var select = document.getElementById('author-select');
  var selectedId = select.value;
  var data = new URLSearchParams({
    fromname: document.getElementById('fromname').value,
    fromaddress: document.getElementById('fromaddress').value,
    fromphone: document.getElementById('fromphone').value,
    fromemail: document.getElementById('fromemail').value
  });

  try {
    var url, method;
    if (selectedId) {
      url = '/authors/' + selectedId;
      method = 'PUT';
    } else {
      url = '/authors';
      method = 'POST';
    }

    var resp = await fetch(url, {
      method: method,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: data.toString()
    });
    if (!resp.ok) throw new Error('Speichern fehlgeschlagen');

    var author = await resp.json();

    if (selectedId) {
      // Update existing option
      var opt = select.querySelector('option[value="' + selectedId + '"]');
      if (opt) {
        opt.textContent = author.fromname;
        opt.dataset.fromname = author.fromname;
        opt.dataset.fromaddress = author.fromaddress;
        opt.dataset.fromphone = author.fromphone;
        opt.dataset.fromemail = author.fromemail;
      }
    } else {
      // Add new option and select it
      var newOpt = document.createElement('option');
      newOpt.value = author.id;
      newOpt.textContent = author.fromname;
      newOpt.dataset.fromname = author.fromname;
      newOpt.dataset.fromaddress = author.fromaddress;
      newOpt.dataset.fromphone = author.fromphone;
      newOpt.dataset.fromemail = author.fromemail;
      select.appendChild(newOpt);
      select.value = author.id;
      document.getElementById('btn-delete-author').style.display = '';
    }

    showStatus('Absender gespeichert', 'success');
  } catch (e) {
    showStatus('Fehler: ' + e.message, 'error');
  }
}

async function deleteAuthor() {
  var select = document.getElementById('author-select');
  if (!select.value) return;
  if (!confirm('Absender wirklich löschen?')) return;

  try {
    var resp = await fetch('/authors/' + select.value, { method: 'DELETE' });
    if (!resp.ok) throw new Error('Löschen fehlgeschlagen');

    var opt = select.querySelector('option[value="' + select.value + '"]');
    if (opt) opt.remove();
    select.value = '';
    document.getElementById('btn-delete-author').style.display = 'none';
    showStatus('Absender gelöscht', 'success');
  } catch (e) {
    showStatus('Fehler: ' + e.message, 'error');
  }
}

// === Attachment Management ===

async function uploadAttachments() {
  var input = document.getElementById('attachment-input');
  if (!input.files.length) return;

  // Must save first to have a letter ID
  if (!window.letterId) {
    await saveLetter();
    if (!window.letterId) {
      showStatus('Bitte zuerst den Brief speichern', 'error');
      return;
    }
  }

  for (var i = 0; i < input.files.length; i++) {
    var file = input.files[i];
    var formData = new FormData();
    formData.append('file', file);

    try {
      var resp = await fetch('/letters/' + window.letterId + '/attachments', {
        method: 'POST',
        body: formData
      });
      if (!resp.ok) {
        var errText = await resp.text();
        throw new Error(errText);
      }

      var letter = await resp.json();
      renderAttachments(letter.attachments || []);
      showStatus('Anhang hinzugefügt', 'success');
    } catch (e) {
      showStatus('Upload-Fehler: ' + e.message, 'error');
    }
  }

  input.value = '';
}

async function removeAttachment(filename) {
  if (!window.letterId) return;

  try {
    var resp = await fetch('/letters/' + window.letterId + '/attachments/' + encodeURIComponent(filename), {
      method: 'DELETE'
    });
    if (!resp.ok) throw new Error('Löschen fehlgeschlagen');

    var letter = await resp.json();
    renderAttachments(letter.attachments || []);
    showStatus('Anhang entfernt', 'success');
  } catch (e) {
    showStatus('Fehler: ' + e.message, 'error');
  }
}

function renderAttachments(attachments) {
  var list = document.getElementById('attachments-list');
  list.innerHTML = '';
  attachments.forEach(function (att) {
    var div = document.createElement('div');
    div.className = 'attachment-item';
    div.dataset.filename = att.filename;
    div.innerHTML =
      '<span class="attachment-name">' + (att.original || att.filename) + '</span>' +
      '<button type="button" class="btn btn-small btn-danger" onclick="removeAttachment(\'' +
      att.filename.replace(/'/g, "\\'") + '\')">Entfernen</button>';
    list.appendChild(div);
  });
}

// === PDF Preview ===

async function compilePdf() {
  var data = getFormData();
  var params = new URLSearchParams(data);

  var url;
  if (window.letterId) {
    await saveLetter();
    url = '/letters/' + window.letterId + '/compile';
  } else {
    url = '/compile';
  }

  var resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: window.letterId ? '' : params.toString()
  });

  if (!resp.ok) {
    var errData = await resp.json().catch(function () { return { log: 'Unbekannter Fehler' }; });
    showErrorModal(errData.log || 'Kompilierung fehlgeschlagen');
    return null;
  }

  return await resp.blob();
}

async function previewPdf() {
  showStatus('PDF wird erstellt...', 'success');

  try {
    var blob = await compilePdf();
    if (!blob) return;

    var blobUrl = URL.createObjectURL(blob);
    var preview = document.getElementById('pdf-preview');
    var iframe = document.getElementById('pdf-iframe');
    iframe.src = blobUrl;
    preview.style.display = 'block';
    preview.scrollIntoView({ behavior: 'smooth' });

    showStatus('PDF erstellt', 'success');
  } catch (e) {
    showStatus('PDF-Fehler: ' + e.message, 'error');
  }
}

function closePdfPreview() {
  var preview = document.getElementById('pdf-preview');
  var iframe = document.getElementById('pdf-iframe');
  if (iframe.src) URL.revokeObjectURL(iframe.src);
  iframe.src = '';
  preview.style.display = 'none';
}

// === PDF Download ===

async function downloadPdf() {
  showStatus('PDF wird erstellt...', 'success');

  try {
    var blob = await compilePdf();
    if (!blob) return;

    var blobUrl = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = blobUrl;
    a.download = 'brief.pdf';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(blobUrl);

    showStatus('PDF heruntergeladen', 'success');
  } catch (e) {
    showStatus('PDF-Fehler: ' + e.message, 'error');
  }
}

// === Error Modal ===

function showErrorModal(logText) {
  var modal = document.getElementById('error-modal');
  var log = document.getElementById('error-modal-log');
  log.textContent = logText;
  modal.style.display = 'flex';
}

function closeErrorModal() {
  document.getElementById('error-modal').style.display = 'none';
}

// === Delete Letter (from list page) ===

async function deleteLetter(id) {
  if (!confirm('Brief wirklich löschen?')) return;

  try {
    var resp = await fetch('/letters/' + id, { method: 'DELETE' });
    if (!resp.ok) throw new Error('Löschen fehlgeschlagen');
    var card = document.querySelector('[data-id="' + id + '"]');
    if (card) card.remove();
  } catch (e) {
    alert('Fehler: ' + e.message);
  }
}
