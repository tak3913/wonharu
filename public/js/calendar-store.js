(() => {
  const savedKey = 'duck-calendar:saved-events:v1';
  const keyFor = userId => userId ? `${savedKey}:user:${userId}` : savedKey;
  function read(key) {
    try {
      const value = JSON.parse(localStorage.getItem(key) || '{}');
      return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    } catch { return {}; }
  }
  const onDate = (schedule, date) => Array.isArray(schedule[date]) ? schedule[date] : [];
  const identity = item => item.canonicalId || (/^PF\d+$/.test(item.id || '') ? `kopis:${item.id}` : item.id);
  function add(key, date, item) {
    const schedule = read(key);
    if (onDate(schedule, date).some(existing => identity(existing) === identity(item))) return false;
    schedule[date] = [...onDate(schedule, date), item];
    localStorage.setItem(key, JSON.stringify(schedule));
    return true;
  }
  function remove(key, date, id) {
    const schedule = read(key);
    schedule[date] = onDate(schedule, date).filter(item => item.id !== id);
    if (!schedule[date].length) delete schedule[date];
    localStorage.setItem(key, JSON.stringify(schedule));
  }
  window.daylogCalendar = { keyFor, read, onDate, identity, add, remove };
})();
