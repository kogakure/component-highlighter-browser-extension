// "Highlight this page": outlines and labels this page's own data-component elements.
const toggle = document.querySelector('.page-toggle');
const status = document.querySelector('.toast');

function announce(text) {
	status.textContent = text;
	status.classList.add('is-visible');
	clearTimeout(announce.timer);
	announce.timer = setTimeout(() => status.classList.remove('is-visible'), 1200);
}

function setHighlighting(on) {
	document.documentElement.classList.toggle('is-highlighting', on);
	toggle.setAttribute('aria-pressed', String(on));
}

toggle.hidden = false;
toggle.addEventListener('click', () => {
	setHighlighting(toggle.getAttribute('aria-pressed') !== 'true');
});

// The extension's own shortcut wins when it is installed; without it, this page answers.
document.addEventListener('keydown', (event) => {
	if (event.altKey && event.shiftKey && event.code === 'KeyK') {
		event.preventDefault();
		const on = toggle.getAttribute('aria-pressed') !== 'true';
		setHighlighting(on);
		announce(on ? 'Highlighting on' : 'Highlighting off');
	}
});

// Labels copy their value, like the extension's: "Copied" for a second.
document.addEventListener('click', async (event) => {
	const tag = event.target.closest('[data-copy]');
	if (!tag) return;
	const value = tag.dataset.copy;
	try {
		await navigator.clipboard.writeText(value);
	} catch {
		announce('Copying is blocked here');
		return;
	}
	tag.textContent = 'Copied';
	tag.classList.add('is-copied');
	announce(`Copied ${value}`);
	setTimeout(() => {
		tag.textContent = value;
		tag.classList.remove('is-copied');
	}, 1000);
});
