const toBoolean = (value) => {
  if (typeof value === 'string') {
    return ['1', 'true', 'yes', 'on'].includes(value.trim().toLowerCase());
  }
  return value === true || value === 1;
};

module.exports = toBoolean;
