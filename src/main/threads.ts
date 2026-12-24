// Must be imported before anything reads a file: the number is fixed at the first read.
process.env['UV_THREADPOOL_SIZE'] ??= '16'
