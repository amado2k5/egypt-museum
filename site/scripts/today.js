// "Today": goes to the page of today's date. The date comes from the clock of the device. Nothing is read from
// the visitor and nothing is sent. With no script, the page shows the twelve months with their days as links.
const now = new Date();
const two = (n) => String(n).padStart(2, '0');
location.replace(`/day/${two(now.getMonth() + 1)}-${two(now.getDate())}/`);
