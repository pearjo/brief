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
    '<button type="button" class="toolbar-btn" data-action="list" title="Aufzählung">&#8226; Liste</button>' +
    '<button type="button" class="toolbar-btn" data-action="linebreak" title="Zeilenumbruch">&#8629; Umbruch</button>';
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
      case 'list':      insertLatexList(); break;
      case 'linebreak': insertLineBreak(); break;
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

// === PDF Preview ===

async function previewPdf() {
  var data = getFormData();
  var params = new URLSearchParams(data);

  showStatus('PDF wird erstellt...', 'success');

  try {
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
      var errorText = await resp.text();
      throw new Error(errorText.substring(0, 300));
    }

    var blob = await resp.blob();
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
  var data = getFormData();
  var params = new URLSearchParams(data);

  showStatus('PDF wird erstellt...', 'success');

  try {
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
      var errorText = await resp.text();
      throw new Error(errorText.substring(0, 300));
    }

    var blob = await resp.blob();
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
