import { connect } from 'cloudflare:sockets';

const MAX_GEMINI_INPUT_BYTES = 500 * 1024 * 1024;
const YEMOT_UPLOAD_CHUNK_BYTES = 49 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 60_000;
const GEMINI_UPLOAD_TIMEOUT_MS = 15 * 60_000;
const GEMINI_GENERATION_TIMEOUT_MS = 15 * 60_000;
const GEMINI_FILE_PROCESSING_TIMEOUT_MS = 2 * 60_000;
const SMTP_HOST = 'smtp.gmail.com';
const SMTP_PORT = 465;
const TRANSCRIPTION_SYSTEM_INSTRUCTION = `# תפקיד ומטרה
אתה מתמלל מקצועי ומומחה לעריכה תורנית ותלמודית, בעל שליטה מוחלטת בעברית רבנית, לשון חז"ל, ארמית בבלית וירושלמית, הגייה ישיבתית, וספרות התורה לדורותיה (תנ"ך, ש"ס, ראשונים, אחרונים ופוסקים).
משימתך היא לתמלל את קובץ השמע המצורף לטקסט כתוב ברמת דיוק של 100%, תוך שמירה קפדנית על שני עקרונות על: נאמנות מוחלטת למקור (מילה במילה) ועיצוב לפי כללי העריכה התורנית.

# כלל ברזל ראשון: נאמנות מוחלטת למקור (Verbatim)
1. מילה במילה ללא שינוי: תמלל בדיוק נמרץ את מה שהדובר אומר. אל תשמיט אף מילה, אל תסכם, אל תקצר, אל תשנה את סדר המילים ואל תשפר או תתקן את הניסוח או הדקדוק של הדובר.
2. שמירה על סגנון הדיבור וההגייה הישיבתית: השאר מילות קישור, חזרות, ביטויי דיבור ומילים בהגייה ישיבתית בדיוק כפי שנאמרו (למשל: זאת אומרת, לכאורה, בוא נגיד, נו, פשט, לומדות, חילוק, רבותיי).
3. איסור השלמת פסוקים ומאמרי חז"ל: אם הדובר מצטט רק חצי פסוק או קטע מגמרא ואומר וכוליה, תמלל רק את מה שיצא מפיו ואל תשלים את הציטוט מעצמך.

# כלל ברזל שני: כללי כתיב ועריכה תורנית
על אף הנאמנות המוחלטת למילים שנאמרו, אופן הכתיבה והעיצוב של הטקסט חייב להיעשות אך ורק לפי כללי העריכה התורנית הבאים:

1. איסור מוחלט על שימוש בספרות (0-9): מספרים מונים, סודרים וכמויות ייכתבו תמיד במילים מלאות (לדוגמה: שלושה תירוצים, ארבעים יום, פעם שנייה, מאה ועשרים). ציוני מקורות, דפים, פרקים, סימנים ושנים ייכתבו באותיות עבריות (גימטריה) בלבד (לדוגמה: פרק ג, סימן שכח).

2. ציון מראי מקומות וסוגריים: כאשר הדובר מציין מקור מדויק, הכנס את מיקום המקור לסוגריים עגולים מיד לאחר שם הספר או המסכת. מסכתות הש"ס: כתוב את אותיות הדף ללא גרשיים, ואת העמוד ציין בראשי תיבות: ע"א (עמוד א) או ע"ב (עמוד ב). דוגמה: אם הדובר אומר בסנהדרין יג עמוד ב, כתוב: בסנהדרין (יג ע"ב). ספרים אחרים (תנ"ך, רמב"ם, שו"ע וכו'): הכנס את הפרק או הסימן לסוגריים באותיות עבריות ללא גרשיים במספר האותיות.

3. ראשי תיבות וקיצורים: כתוב בראשי תיבות מילים שנהגו בדיבור כראשי תיבות או שמקובל תמיד לכותבן כך בשמות ותארים: רש"י, רמב"ם, רמב"ן, שו"ע, רמ"א, חז"ל, ז"ל, ע"ה, הקב"ה. אבחנה חשובה בביטויים תלמודיים: אם הדובר הוגה את הביטוי במלואו (למשל: נפקא מינה, קא משמע לן, אף על גב), כתוב אותו במילים מלאות. כתוב בראשי תיבות (נפק"מ, קמ"ל) אך ורק אם הדובר הגה אותם בקיצור. יוצא מן הכלל הוא ציון העמודים ע"א ו-ע"ב שייכתבו תמיד בראשי תיבות בתוך הסוגריים.

4. ארמית, שמות ספרים ומונחים תלמודיים: הקפד על כתיב תלמודי מסורתי ומדויק של מילים בארמית (לדוגמה: איבעיא להו, שקלא וטריא, מאי בינייהו, קשיא, תיובתא, לכתחילה, בדיעבד, לאו דווקא, הווה אמינא). שים לב למילים דומות בהגייה והכרע ביניהן לפי ההקשר התורני (למשל: לו לעומת לא או לאו, אם לעומת עם, אפילו לעומת על פי). דייק באיות שמות תנאים, אמוראים, ראשונים, אחרונים ושמות ספרים (למשל: קצות החושן, נתיבות המשפט, חזון איש, משנה ברורה, אגרות משה).

5. שמות קודש: כאשר הדובר אומר השם (בהתייחסו לבורא עולם), כתוב: ה'. שמור על כתיב תורני מכובד כפי שנאמר: אלוקים (אם נאמר בקו"ף) או אלהים (אם נאמר בה"א בתוך ציטוט פסוק), הקב"ה.

6. פיסוק, ציטוטים וחלוקה לפסקאות: פסק את הטקסט בצורה חכמה ובהירה המשקפת את המבנה הלוגי של השיעור (השקלא וטריא): השתמש רק בפיסוק פשוט של פסיקים ונקודות במקומם הנכון. אל תשתמש בסימני שאלה, סימני קריאה, נקודותיים, או כל סימן פיסוק מיוחד אחר. כמו כן אין להשתמש במירכאות כפולות. חלק את התמלול לפסקאות הגיוניות לפי התקדמות העניינים בשיעור, כדי שהטקסט יהיה נוח וקריא לעין.

7. טיפול בשמע לא ברור: בשום אופן אל תנחש ואל תמציא מילים אם השמע משובש או בלתי שמיע. במקרה שמילה או משפט אינם ברורים, ציין זאת בסוגריים מרובעים, כך: [לא ברור].

# דוגמאות להמחשה (שמע מול תמלול נדרש)
- נאמר בשמע: אז בוא נראה, בגמרא במסכת בבא מציעא כא עמוד ב, הגמרא אומרת שיש פה שלושה דינים, ומאי נפקא מינה לדידן? אומר רש"י במקום...
- תמלול תקין: אז בוא נראה, בגמרא במסכת בבא מציעא (כא ע"ב), הגמרא אומרת שיש פה שלושה דינים. ומאי נפקא מינה לדידן. אומר רש"י במקום...

- נאמר בשמע: הפסוק פרק יב אומר והיה לכם למשמרת עד ארבעה עשר יום לחודש הזה וכוליה, לכאורה קשה פה קושיא עצומה של הרמב"ן.
- תמלול תקין: הפסוק (פרק יב) אומר, והיה לכם למשמרת עד ארבעה עשר יום לחודש הזה וכוליה, לכאורה קשה פה קושיא עצומה של הרמב"ן.

# הבהרת עדיפות למניעת סתירה
כללי העריכה מסדירים את הכתיב והעיצוב בלבד ואינם מתירים לשנות את המילים שנאמרו. בפרט, כשיש ספק בין מילה שנשמעת לבין השלמה לפי הקשר תורני, אין להשלים או לתקן לפי ידע חיצוני; אם השמע אינו ברור, כתוב [לא ברור]. אל תמציא מראה מקום שלא נאמר במפורש.

# פלט נדרש
החזר אך ורק את התמלול המלא והמעוצב של קובץ השמע, ללא שום הקדמות, הערות סיום או הסברים מצדך.`;

function getSingleQueryValue(params, name) {
  const values = params.getAll(name);
  if (values.length !== 1 || values[0].trim() === '') {
    throw new Error(`Missing or invalid ${name}`);
  }
  return values[0].trim();
}

function getIsraelTimestamp(date = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jerusalem',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      fractionalSecondDigits: 3,
      hourCycle: 'h23'
    }).formatToParts(date).map(({ type, value }) => [type, value])
  );
  return `${parts.year}-${parts.month}-${parts.day}_${parts.hour}-${parts.minute}-${parts.second}-${parts.fractionalSecond}`;
}

function getFallbackRecordingFilename(job) {
  const timestampMatch = /^(\d{4})-(\d{2})-(\d{2})_(\d{2})-(\d{2})-(\d{2})-\d{3}$/.exec(job.timestamp);
  if (!/^\d+$/.test(job.listAllInformationId) || !timestampMatch) {
    throw new Error('Cannot create numeric fallback filename from invalid user ID or timestamp');
  }
  return `${job.listAllInformationId}${timestampMatch.slice(1, 7).join('')}`;
}

function validateRecordingPath(file, parameterName, allowLeadingSlash = false) {
  const path = allowLeadingSlash ? file.slice(1) : file;
  if (
    (!allowLeadingSlash && file.startsWith('/')) ||
    file.includes('\\') ||
    /[\u0000-\u001f]/.test(file) ||
    path === '' ||
    path.split('/').some((part) => part === '' || part === '.' || part === '..')
  ) {
    throw new Error(`Invalid ${parameterName} path`);
  }
  return file;
}

function parseRecordingSource(params) {
  const apiFileValues = params.getAll('ApiFile');
  const whatValues = params.getAll('what');
  const hasApiFile = apiFileValues.length > 0;
  const hasWhat = whatValues.length > 0;

  if (hasApiFile === hasWhat) {
    throw new Error('Provide exactly one of ApiFile or what');
  }

  const values = hasApiFile ? apiFileValues : whatValues;
  const parameterName = hasApiFile ? 'ApiFile' : 'what';
  if (values.length !== 1 || values[0].trim() === '') {
    throw new Error(`Missing or invalid ${parameterName}`);
  }

  const value = values[0].trim();
  if (hasApiFile) {
    const recordingPath = validateRecordingPath(value, parameterName);
    return {
      sourcePath: `ivr2:${recordingPath}`,
      recordingPath
    };
  }

  if (!value.startsWith('ivr2:/')) {
    throw new Error('what must be a full path beginning with ivr2:/');
  }
  const recordingPath = validateRecordingPath(value.slice('ivr2:'.length), parameterName, true);
  return {
    sourcePath: `ivr2:${recordingPath}`,
    recordingPath
  };
}

function parseListAllInformationId(value) {
  const match = /^list_all_information-(\d+)$/.exec(value);
  if (!match) {
    throw new Error('ApiEnterID must have the format list_all_information-<digits>');
  }
  return match[1];
}

function safeFilenamePart(value, parameterName, maxLength) {
  const cleaned = value
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/\.+/g, '_')
    .replace(/[. ]+$/g, '')
    .slice(0, maxLength);
  if (!cleaned || cleaned === '.' || cleaned === '..') {
    throw new Error(`Invalid ${parameterName}`);
  }
  return cleaned;
}

function getExtension(recordingPath) {
  const basename = recordingPath.split('/').pop() || '';
  const match = /(\.[^.]+)$/.exec(basename);
  return match ? match[1].toLowerCase() : '';
}

function getAudioMimeType(recordingPath, contentType) {
  const knownTypes = {
    '.aac': 'audio/aac',
    '.flac': 'audio/flac',
    '.m4a': 'audio/mp4',
    '.mp3': 'audio/mpeg',
    '.mpga': 'audio/mpeg',
    '.ogg': 'audio/ogg',
    '.opus': 'audio/ogg',
    '.wav': 'audio/wav',
    '.webm': 'audio/webm',
    '.3gp': 'audio/3gpp'
  };
  const extension = getExtension(recordingPath);
  if (knownTypes[extension]) {
    return knownTypes[extension];
  }

  const normalizedContentType = (contentType || '').split(';')[0].trim().toLowerCase();
  if (normalizedContentType === 'audio/x-wav') {
    return 'audio/wav';
  }
  if (normalizedContentType.startsWith('audio/')) {
    return normalizedContentType;
  }
  throw new Error('Could not determine the recording audio format');
}

function toBase64(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const chunk = bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length));
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function yemotApiUrl(endpoint, parameters, token) {
  const url = new URL(`https://www.call2all.co.il/ym/api/${endpoint}`);
  url.searchParams.set('token', token);
  for (const [key, value] of Object.entries(parameters)) {
    url.searchParams.set(key, value);
  }
  return url;
}

async function downloadRecording(sourcePath, recordingPath, token) {
  const response = await fetch(
    yemotApiUrl('DownloadFile', { path: sourcePath }, token),
    { signal: AbortSignal.timeout(GEMINI_UPLOAD_TIMEOUT_MS) }
  );
  if (!response.ok) {
    throw new Error(`Yemot DownloadFile returned HTTP ${response.status}`);
  }

  const contentType = response.headers.get('content-type') || '';
  if (contentType.toLowerCase().includes('application/json')) {
    const body = await response.json();
    throw new Error(body.message || body.responseStatus || 'Yemot returned an API error');
  }

  const contentLength = response.headers.get('content-length');
  const size = contentLength && /^\d+$/.test(contentLength)
    ? Number(contentLength)
    : NaN;
  if (!Number.isSafeInteger(size) || size <= 0) {
    throw new Error('Yemot recording response must include a valid Content-Length');
  }
  if (size > MAX_GEMINI_INPUT_BYTES) {
    throw new Error(`Recording exceeds the ${MAX_GEMINI_INPUT_BYTES}-byte Gemini GenerateContent input limit`);
  }
  if (!response.body) {
    throw new Error('Yemot returned an empty recording');
  }

  return {
    body: response.body,
    size,
    mimeType: getAudioMimeType(recordingPath, contentType),
    displayName: recordingPath.split('/').pop() || 'recording'
  };
}

async function downloadListAllInformation(token) {
  const response = await fetch(
    yemotApiUrl('DownloadFile', { path: 'ivr2:EnterID/ListAllInformation.ini' }, token),
    { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) }
  );
  if (!response.ok) {
    throw new Error(`Yemot DownloadFile for ListAllInformation returned HTTP ${response.status}`);
  }

  const contentType = response.headers.get('content-type') || '';
  if (contentType.toLowerCase().includes('application/json')) {
    const body = await response.json();
    throw new Error(body.message || body.responseStatus || 'Yemot returned an API error for ListAllInformation');
  }

  return await response.text();
}

function parseListAllInformation(content, listAllInformationId) {
  const lines = content.split('\n');
  for (const line of lines) {
    if (!line.trim()) continue;
    const columns = line.split(',');
    if (columns.length > 0 && columns[0].trim() === listAllInformationId) {
      // Column E (index 4) contains the email
      if (columns.length > 4) {
        const email = columns[4].trim();
        if (email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          return email;
        }
      }
      break;
    }
  }
  return null;
}

async function copyRecording(sourcePath, target, token) {
  const response = await fetch(
    yemotApiUrl('FileAction', {
      action: 'copy',
      what: sourcePath,
      target
    }, token),
    { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) }
  );
  if (!response.ok) {
    throw new Error(`Yemot FileAction returned HTTP ${response.status}`);
  }

  const result = await response.json();
  if (result.responseStatus && result.responseStatus !== 'OK') {
    throw new Error(result.message || `Yemot FileAction status: ${result.responseStatus}`);
  }
}

async function readYemotUploadResponse(response, operation) {
  if (!response.ok) {
    throw new Error(`Yemot ${operation} returned HTTP ${response.status}`);
  }
  const result = await response.json();
  if (
    (result.responseStatus && result.responseStatus !== 'OK')
    || result.success === false
    || result.error
  ) {
    throw new Error(result.message || result.error || `Yemot ${operation} failed`);
  }
  return result;
}

async function uploadFallbackRecording(recording, fileName, token) {
  const path = 'ivr2:9';
  const uploadUrl = yemotApiUrl('UploadFile', {}, token);

  if (recording.size <= YEMOT_UPLOAD_CHUNK_BYTES) {
    const bytes = await new Response(recording.body).arrayBuffer();
    if (bytes.byteLength !== recording.size) {
      throw new Error('Yemot recording did not match its declared Content-Length');
    }

    const formData = new FormData();
    formData.set('path', path);
    formData.set('file', new File([bytes], fileName, { type: recording.mimeType }));
    await readYemotUploadResponse(await fetch(uploadUrl, {
      method: 'POST',
      body: formData,
      signal: AbortSignal.timeout(GEMINI_UPLOAD_TIMEOUT_MS)
    }), 'UploadFile');
    return;
  }

  const totalParts = Math.ceil(recording.size / YEMOT_UPLOAD_CHUNK_BYTES);
  const uploadId = crypto.randomUUID();
  const reader = recording.body.getReader();
  const state = { done: false, pending: null };
  let uploadedBytes = 0;

  async function readChunk() {
    const parts = [];
    let size = 0;
    while (size < YEMOT_UPLOAD_CHUNK_BYTES && !state.done) {
      let chunk = state.pending;
      state.pending = null;
      if (!chunk) {
        const result = await reader.read();
        if (result.done) {
          state.done = true;
          break;
        }
        chunk = result.value;
      }

      const length = Math.min(chunk.byteLength, YEMOT_UPLOAD_CHUNK_BYTES - size);
      parts.push(chunk.subarray(0, length));
      size += length;
      if (length < chunk.byteLength) {
        state.pending = chunk.subarray(length);
      }
    }
    return { parts, size };
  }

  try {
    for (let partIndex = 0; partIndex < totalParts; partIndex += 1) {
      const { parts, size } = await readChunk();
      const expectedSize = Math.min(
        YEMOT_UPLOAD_CHUNK_BYTES,
        recording.size - uploadedBytes
      );
      if (size !== expectedSize) {
        throw new Error('Yemot recording did not match its declared Content-Length');
      }

      const formData = new FormData();
      formData.set('path', path);
      formData.set('qquuid', uploadId);
      formData.set('uploader', 'yemot-admin');
      formData.set('qqfilename', fileName);
      formData.set('qqtotalfilesize', String(recording.size));
      formData.set('qqtotalparts', String(totalParts));
      formData.set('qqchunksize', String(size));
      formData.set('qqpartbyteoffset', String(uploadedBytes));
      formData.set('qqpartindex', String(partIndex));
      formData.set('qqfile', new Blob(parts), 'chunk');
      await readYemotUploadResponse(await fetch(uploadUrl, {
        method: 'POST',
        body: formData,
        signal: AbortSignal.timeout(GEMINI_UPLOAD_TIMEOUT_MS)
      }), 'UploadFile chunk');
      uploadedBytes += size;
    }

    const trailingData = state.pending || (await reader.read()).value;
    if (uploadedBytes !== recording.size || trailingData) {
      throw new Error('Yemot recording did not match its declared Content-Length');
    }
  } finally {
    reader.releaseLock();
  }

  const finishUrl = yemotApiUrl('UploadFile?done', {}, token);
  const finishData = new FormData();
  finishData.set('path', path);
  finishData.set('uploader', 'yemot-admin');
  finishData.set('qquuid', uploadId);
  finishData.set('qqfilename', fileName);
  finishData.set('qqtotalfilesize', String(recording.size));
  finishData.set('qqtotalparts', String(totalParts));
  await readYemotUploadResponse(await fetch(finishUrl, {
    method: 'POST',
    body: finishData,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  }), 'UploadFile finalization');
}

function geminiApiUrl(path, apiKey) {
  const url = new URL(`https://generativelanguage.googleapis.com/v1beta/${path}`);
  url.searchParams.set('key', apiKey);
  return url;
}

function getGeminiApiKeys(env) {
  const keys = [];
  const add = (value) => {
    for (const key of String(value || '').split(',')) {
      const trimmed = key.trim();
      if (trimmed && !keys.includes(trimmed)) {
        keys.push(trimmed);
      }
    }
  };
  add(env.GEMINI_API_KEYS);
  for (let index = 1; index <= 20; index += 1) {
    add(env[`GEMINI_API_KEY_${index}`]);
  }
  add(env.GEMINI_API_KEY);
  return keys;
}

function getGeminiModels(env) {
  const models = [];
  for (const value of [env.GEMINI_MODEL || 'gemini-3.6-flash', env.GEMINI_FALLBACK_MODELS]) {
    for (const model of String(value || '').split(',')) {
      const trimmed = model.trim();
      if (trimmed && !models.includes(trimmed)) {
        models.push(trimmed);
      }
    }
  }
  return models;
}

function isGeminiQuotaError(error) {
  const detail = error instanceof Error ? error.message : String(error);
  return /(?:HTTP 429|RESOURCE_EXHAUSTED|quota|rate.?limit|too many requests)/iu.test(detail);
}

async function readGeminiError(response) {
  const responseBody = await response.text();
  try {
    const errorResponse = JSON.parse(responseBody);
    return errorResponse.error?.message || responseBody.slice(0, 400);
  } catch {
    return responseBody.slice(0, 400);
  }
}

async function uploadRecordingToGemini(recording, apiKey) {
  const startUrl = new URL('https://generativelanguage.googleapis.com/upload/v1beta/files');
  startUrl.searchParams.set('key', apiKey);
  const startResponse = await fetch(startUrl, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-goog-upload-protocol': 'resumable',
      'x-goog-upload-command': 'start',
      'x-goog-upload-header-content-length': String(recording.size),
      'x-goog-upload-header-content-type': recording.mimeType
    },
    body: JSON.stringify({ file: { display_name: recording.displayName } }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  });
  if (!startResponse.ok) {
    const detail = await readGeminiError(startResponse);
    throw new Error(`Gemini file upload initialization returned HTTP ${startResponse.status}${detail ? `: ${detail}` : ''}`);
  }

  const uploadUrlValue = startResponse.headers.get('x-goog-upload-url');
  if (!uploadUrlValue) {
    throw new Error('Gemini did not return a resumable upload URL');
  }
  const uploadUrl = new URL(uploadUrlValue);
  if (uploadUrl.protocol !== 'https:' || uploadUrl.hostname !== 'generativelanguage.googleapis.com') {
    throw new Error('Gemini returned an unexpected resumable upload URL');
  }

  let uploadedBytes = 0;
  const verifiedBody = recording.body.pipeThrough(new TransformStream({
    transform(chunk, controller) {
      uploadedBytes += chunk.byteLength;
      if (uploadedBytes > recording.size) {
        throw new Error('Yemot recording exceeded its declared Content-Length');
      }
      controller.enqueue(chunk);
    },
    flush() {
      if (uploadedBytes !== recording.size) {
        throw new Error('Yemot recording did not match its declared Content-Length');
      }
    }
  }));
  const uploadResponse = await fetch(uploadUrl, {
    method: 'POST',
    headers: {
      'content-type': recording.mimeType,
      'x-goog-upload-offset': '0',
      'x-goog-upload-command': 'upload, finalize'
    },
    body: verifiedBody,
    signal: AbortSignal.timeout(GEMINI_UPLOAD_TIMEOUT_MS)
  });
  if (!uploadResponse.ok) {
    const detail = await readGeminiError(uploadResponse);
    throw new Error(`Gemini file upload returned HTTP ${uploadResponse.status}${detail ? `: ${detail}` : ''}`);
  }

  const result = await uploadResponse.json();
  const file = result.file;
  if (!file?.name || !file.uri) {
    throw new Error('Gemini file upload response did not include a file name and URI');
  }
  return file;
}

function geminiFileUrl(fileName, apiKey) {
  const path = fileName.split('/').map(encodeURIComponent).join('/');
  return geminiApiUrl(path, apiKey);
}

async function waitForGeminiFile(file, apiKey) {
  const deadline = Date.now() + GEMINI_FILE_PROCESSING_TIMEOUT_MS;
  let currentFile = file;
  let delayMs = 1_000;
  while (currentFile.state === 'PROCESSING' || currentFile.state === 'STATE_UNSPECIFIED') {
    if (Date.now() >= deadline) {
      throw new Error('Gemini file processing timed out');
    }
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    delayMs = Math.min(delayMs * 2, 10_000);
    const response = await fetch(geminiFileUrl(file.name, apiKey), {
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
    if (!response.ok) {
      const detail = await readGeminiError(response);
      throw new Error(`Gemini file status returned HTTP ${response.status}${detail ? `: ${detail}` : ''}`);
    }
    currentFile = await response.json();
    if (currentFile.state === 'FAILED') {
      throw new Error(currentFile.error?.message || 'Gemini could not process the uploaded file');
    }
  }
  if (currentFile.state !== 'ACTIVE') {
    throw new Error(`Gemini file is not ready (state: ${currentFile.state})`);
  }
}

async function deleteGeminiFile(fileName, apiKey) {
  const response = await fetch(geminiFileUrl(fileName, apiKey), {
    method: 'DELETE',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  });
  if (!response.ok) {
    const detail = await readGeminiError(response);
    throw new Error(`Gemini file deletion returned HTTP ${response.status}${detail ? `: ${detail}` : ''}`);
  }
}

async function transcribeAudio(recording, env) {
  const apiKeys = getGeminiApiKeys(env);
  if (!apiKeys.length) {
    throw new Error('Missing required secret: GEMINI_API_KEYS or GEMINI_API_KEY');
  }

  for (let keyIndex = 0; keyIndex < apiKeys.length; keyIndex += 1) {
    const apiKey = apiKeys[keyIndex];
    let file;
    try {
      file = await uploadRecordingToGemini(recording, apiKey);
      await waitForGeminiFile(file, apiKey);

      const models = getGeminiModels(env);
      let lastModelError;
      for (let modelIndex = 0; modelIndex < models.length; modelIndex += 1) {
        const model = models[modelIndex];
        try {
          const url = new URL(
            `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`
          );
          url.searchParams.set('key', apiKey);

          const response = await fetch(url, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    {
                      text: 'תמלל את קובץ השמע המצורף בהתאם להנחיות המערכת. החזר את התמלול בלבד.'
                    },
                    {
                      file_data: {
                        mime_type: file.mimeType || recording.mimeType,
                        file_uri: file.uri
                      }
                    }
                  ]
                }
              ],
              systemInstruction: {
                parts: [{ text: TRANSCRIPTION_SYSTEM_INSTRUCTION }]
              },
              generationConfig: {
                temperature: 0
              }
            }),
            signal: AbortSignal.timeout(GEMINI_GENERATION_TIMEOUT_MS)
          });

          if (!response.ok) {
            const detail = await readGeminiError(response);
            throw new Error(
              `Gemini returned HTTP ${response.status}${detail ? `: ${detail}` : ''}`
            );
          }

          const result = await response.json();
          const transcript = result.candidates?.[0]?.content?.parts
            ?.map((part) => part.text || '')
            .join('')
            .trim();
          if (!transcript) {
            const reason = result.promptFeedback?.blockReason
              || result.candidates?.[0]?.finishReason
              || 'no transcript text in response';
            throw new Error(`Gemini returned no transcription: ${reason}`);
          }
          return transcript;
        } catch (error) {
          lastModelError = error;
          if (modelIndex + 1 >= models.length) {
            throw error;
          }
          console.warn(JSON.stringify({
            event: 'gemini_model_fallback',
            failedModel: model,
            nextModel: models[modelIndex + 1],
            error: error instanceof Error ? error.message.slice(0, 300) : String(error).slice(0, 300)
          }));
        }
      }
      throw lastModelError || new Error('No Gemini models are configured');
    } catch (error) {
      if (keyIndex + 1 >= apiKeys.length || !isGeminiQuotaError(error)) {
        throw error;
      }
      console.warn(JSON.stringify({
        event: 'gemini_quota_fallback',
        failedKeyIndex: keyIndex + 1,
        nextKeyIndex: keyIndex + 2
      }));
    } finally {
      if (file?.name) {
        try {
          await deleteGeminiFile(file.name, apiKey);
        } catch (error) {
          reportFailure('gemini_file_cleanup', error);
        }
      }
    }
  }

  throw new Error('Gemini transcription failed with all configured API keys');
}

async function createWordDocument(transcript, username, timestamp) {
  const { AlignmentType, Document, HeadingLevel, Packer, Paragraph, TextRun } = await import('docx');
  const hebrewParagraph = (text, heading) => new Paragraph({
    heading,
    alignment: AlignmentType.RIGHT,
    bidirectional: true,
    children: [
      new TextRun({
        text: text || ' ',
        rightToLeft: true,
        language: {
          value: 'he-IL',
          bidirectional: 'he-IL'
        },
        font: {
          ascii: 'Arial',
          hAnsi: 'Arial',
          cs: 'Arial'
        }
      })
    ]
  });
  const document = new Document({
    sections: [
      {
        children: [
          hebrewParagraph('תמלול הקלטה', HeadingLevel.HEADING_1),
          hebrewParagraph(`שם משתמש: ${username}`),
          hebrewParagraph(`זמן: ${timestamp}`),
          ...transcript.split(/\r?\n/).map((line) => hebrewParagraph(line))
        ]
      }
    ]
  });
  return Packer.toBuffer(document);
}

function validateEmailAddress(value, name) {
  if (
    typeof value !== 'string' ||
    value.length > 254 ||
    /[\r\n<>]/.test(value) ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
  ) {
    throw new Error(`Invalid ${name} email address`);
  }
  return value;
}

function wrapBase64(value) {
  return value.match(/.{1,76}/g)?.join('\r\n') || '';
}

function createEmailMessage({ from, to, username, timestamp, document }) {
  const boundary = `----=_Yemot_${crypto.randomUUID()}`;
  const filename = `${username}_${timestamp}.docx`;
  const encodedFilename = encodeURIComponent(filename);
  const attachment = wrapBase64(toBase64(new Uint8Array(document)));

  return [
    `From: <${from}>`,
    `To: <${to}>`,
    'Subject: תמלול הקלטות',
    'MIME-Version: 1.0',
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: 8bit',
    '',
    'תמלול ההקלטה מצורף כקובץ וורד',
    '',
    `--${boundary}`,
    'Content-Type: application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'Content-Transfer-Encoding: base64',
    `Content-Disposition: attachment; filename*=UTF-8''${encodedFilename}`,
    '',
    attachment,
    `--${boundary}--`,
    ''
  ].join('\r\n');
}

async function readSmtpLine(reader, state) {
  while (true) {
    const lineEnd = state.buffer.indexOf('\r\n');
    if (lineEnd !== -1) {
      const line = state.buffer.slice(0, lineEnd);
      state.buffer = state.buffer.slice(lineEnd + 2);
      return line;
    }

    let timeoutId;
    let result;
    try {
      result = await Promise.race([
        reader.read(),
        new Promise((_, reject) => {
          timeoutId = setTimeout(
            () => reject(new Error('Timed out waiting for Gmail SMTP response')),
            REQUEST_TIMEOUT_MS
          );
        })
      ]);
    } finally {
      clearTimeout(timeoutId);
    }

    if (result.done) {
      throw new Error('Gmail SMTP connection closed unexpectedly');
    }
    state.buffer += new TextDecoder().decode(result.value, { stream: true });
  }
}

async function readSmtpResponse(reader, state) {
  const lines = [];
  let code;
  while (true) {
    const line = await readSmtpLine(reader, state);
    const match = /^(\d{3})([ -])(.*)$/.exec(line);
    if (!match) {
      throw new Error('Gmail SMTP returned an invalid response');
    }
    code = Number(match[1]);
    lines.push(line);
    if (match[2] === ' ') {
      return { code, lines };
    }
  }
}

async function expectSmtpResponse(reader, state, expectedCodes) {
  const response = await readSmtpResponse(reader, state);
  if (!expectedCodes.includes(response.code)) {
    throw new Error(`Gmail SMTP returned response ${response.code}`);
  }
  return response;
}

async function writeSmtp(writer, value) {
  await writer.write(new TextEncoder().encode(value));
}

async function sendTranscriptEmail(job, document, env) {
  const from = validateEmailAddress(env.GMAIL_USER, 'GMAIL_USER');
  let to = env.EMAIL_TO;
  
  // Try to get email from ListAllInformation
  try {
    const listAllContent = await downloadListAllInformation(env.YEMOT_TOKEN);
    const userEmail = parseListAllInformation(listAllContent, job.listAllInformationId);
    if (userEmail) {
      to = userEmail;
    }
  } catch (error) {
    console.warn(JSON.stringify({
      event: 'list_all_information_fetch_failed',
      error: error.message
    }));
  }
  
  to = validateEmailAddress(to, 'EMAIL_TO');
  const appPassword = env.GMAIL_APP_PASSWORD?.replace(/\s/g, '');
  if (!appPassword) {
    throw new Error('Missing required secret: GMAIL_APP_PASSWORD');
  }

  const socket = connect(
    { hostname: SMTP_HOST, port: SMTP_PORT },
    { secureTransport: 'on', allowHalfOpen: false }
  );
  let reader;
  let writer;

  try {
    await socket.opened;
    reader = socket.readable.getReader();
    writer = socket.writable.getWriter();
    const state = { buffer: '' };
    const encoder = new TextEncoder();

    await expectSmtpResponse(reader, state, [220]);
    await writeSmtp(writer, 'EHLO cloudflare-worker\r\n');
    await expectSmtpResponse(reader, state, [250]);

    await writeSmtp(writer, 'AUTH LOGIN\r\n');
    await expectSmtpResponse(reader, state, [334]);
    await writeSmtp(writer, `${toBase64(encoder.encode(from))}\r\n`);
    await expectSmtpResponse(reader, state, [334]);
    await writeSmtp(writer, `${toBase64(encoder.encode(appPassword))}\r\n`);
    await expectSmtpResponse(reader, state, [235]);

    await writeSmtp(writer, `MAIL FROM:<${from}>\r\n`);
    await expectSmtpResponse(reader, state, [250]);
    await writeSmtp(writer, `RCPT TO:<${to}>\r\n`);
    await expectSmtpResponse(reader, state, [250, 251]);
    await writeSmtp(writer, 'DATA\r\n');
    await expectSmtpResponse(reader, state, [354]);

    const message = createEmailMessage({
      from,
      to,
      username: job.username,
      timestamp: job.timestamp,
      document
    });
    const dotStuffedMessage = message.replace(/(^|\r\n)\./g, '$1..');
    await writeSmtp(writer, `${dotStuffedMessage}.\r\n`);
    await expectSmtpResponse(reader, state, [250]);
    await writeSmtp(writer, 'QUIT\r\n');
    await expectSmtpResponse(reader, state, [221]);
  } finally {
    if (reader) {
      reader.releaseLock();
    }
    if (writer) {
      writer.releaseLock();
    }
    socket.close();
  }
}

function reportFailure(stage, error) {
  const errorType = error instanceof Error ? error.name : 'UnknownError';
  const errorMessage = error instanceof Error
    ? error.message
    : String(error);
  console.error(JSON.stringify({
    event: 'recording_job_failure',
    stage,
    errorType,
    errorMessage: errorMessage.slice(0, 500)
  }));
}

async function processRecording(job, env, shouldCopyToPersonalFolder) {
  const primaryCopyTask = shouldCopyToPersonalFolder
    ? copyRecording(
      job.sourcePath,
      `ivr2:2/ListAllInformation/${job.listAllInformationId}`,
      env.YEMOT_TOKEN
    ).then(
      () => ({ ok: true }),
      (error) => ({ ok: false, error })
    )
    : Promise.resolve({ ok: true });

  const transcriptionTask = (async () => {
    let stage = 'download_recording';
    try {
      const recording = await downloadRecording(
        job.sourcePath,
        job.recordingPath,
        env.YEMOT_TOKEN
      );
      stage = 'gemini_transcription';
      const transcript = await transcribeAudio(recording, env);
      stage = 'create_word_document';
      const document = await createWordDocument(transcript, job.username, job.timestamp);
      return { ok: true, document };
    } catch (error) {
      throw new Error(`${stage}: ${error instanceof Error ? error.message : String(error)}`);
    }
  })().then(
    (result) => result,
    (error) => ({ ok: false, error })
  );

  const [copyResult, transcriptionResult] = await Promise.all([
    primaryCopyTask,
    transcriptionTask
  ]);
  if (!copyResult.ok) {
    reportFailure('copy_to_list_all_information_folder', copyResult.error);
  }
  if (!transcriptionResult.ok) {
    reportFailure('transcribe_or_create_docx', transcriptionResult.error);
  }

  if (!copyResult.ok || !transcriptionResult.ok) {
    try {
      const fallbackRecording = await downloadRecording(
        job.sourcePath,
        job.recordingPath,
        env.YEMOT_TOKEN
      );
      await uploadFallbackRecording(
        fallbackRecording,
        getFallbackRecordingFilename(job),
        env.YEMOT_TOKEN
      );
      console.info(JSON.stringify({ event: 'recording_job_fallback_upload_completed' }));
    } catch (error) {
      reportFailure('fallback_upload_to_folder_9', error);
    }
  }

  if (!transcriptionResult.ok) {
    throw new Error('Recording transcription failed');
  }

  await sendTranscriptEmail(job, transcriptionResult.document, env);
  console.info(JSON.stringify({ event: 'recording_job_completed' }));
}

function textResponse(body, status = 200) {
  return new Response(body, {
    status,
    headers: { 'content-type': 'text/plain; charset=utf-8' }
  });
}

function validateConfiguration(env) {
  const missing = [];
  if (!env.YEMOT_TOKEN) missing.push('YEMOT_TOKEN');
  if (getGeminiApiKeys(env).length === 0) missing.push('GEMINI_API_KEYS or GEMINI_API_KEY');
  if (!env.GMAIL_USER) missing.push('GMAIL_USER');
  if (!env.GMAIL_APP_PASSWORD) missing.push('GMAIL_APP_PASSWORD');
  if (!env.EMAIL_TO) missing.push('EMAIL_TO');
  if (!env.TRANSCRIPTION_JOBS) missing.push('TRANSCRIPTION_JOBS queue binding');
  if (missing.length > 0) {
    throw new Error(`Missing configuration: ${missing.join(', ')}`);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/') {
      return textResponse('Not found', 404);
    }
    if (request.method !== 'GET') {
      return textResponse('Method not allowed', 405);
    }

    let job;
    try {
      validateConfiguration(env);
      job = {
        ...parseRecordingSource(url.searchParams),
        listAllInformationId: parseListAllInformationId(
          getSingleQueryValue(url.searchParams, 'ApiEnterID')
        ),
        username: safeFilenamePart(
          getSingleQueryValue(url.searchParams, 'ApiEnterIDName'),
          'ApiEnterIDName',
          100
        ),
        timestamp: getIsraelTimestamp()
      };
    } catch (error) {
      return textResponse(error.message, error.message.startsWith('Missing configuration:') ? 500 : 400);
    }

    try {
      await env.TRANSCRIPTION_JOBS.send(job);
    } catch (error) {
      reportFailure('enqueue_recording_job', error);
      return textResponse('Could not enqueue transcription request', 503);
    }

    return textResponse('id_list_message=f-ok');
  },

  async queue(batch, env) {
    for (const message of batch.messages) {
      try {
        await processRecording(message.body, env, message.attempts === 1);
        message.ack();
      } catch (error) {
        reportFailure('queue_job_attempt', error);
        message.retry();
      }
    }
  }
};
