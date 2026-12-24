// "Surprise me": goes to one page of the list on this page, chosen by chance on the device. Nothing is read from
// the visitor and nothing is sent. With no script, the page shows the list.
const links = document.querySelectorAll('[data-surprise] a[href]');
if (links.length) location.replace(links[Math.floor(Math.random() * links.length)].href);
