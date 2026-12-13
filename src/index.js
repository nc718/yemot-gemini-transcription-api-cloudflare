import { connect } from 'cloudflare:sockets';

const MAX_INLINE_AUDIO_BYTES = 18 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 60_000;
const SMTP_HOST = 'smtp.gmail.com';
const SMTP_PORT = 465;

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
    { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) }
  );
  if (!response.ok) {
    throw new Error(`Yemot DownloadFile returned HTTP ${response.status}`);
  }

  const contentType = response.headers.get('content-type') || '';
  if (contentType.toLowerCase().includes('application/json')) {
    const body = await response.json();
    throw new Error(body.message || body.responseStatus || 'Yemot returned an API error');
  }

  const audio = new Uint8Array(await response.arrayBuffer());
  if (audio.length === 0) {
    throw new Error('Yemot returned an empty recording');
  }
  if (audio.length > MAX_INLINE_AUDIO_BYTES) {
    throw new Error(`Recording exceeds the ${MAX_INLINE_AUDIO_BYTES}-byte Gemini inline limit`);
  }

  return {
    audio,
    mimeType: getAudioMimeType(recordingPath, contentType)
  };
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

async function transcribeAudio(audio, mimeType, env) {
  const url = new URL(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.GEMINI_MODEL || 'gemini-3.6-flash')}:generateContent`
  );
  url.searchParams.set('key', env.GEMINI_API_KEY);

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            {
              text: 'Transcribe the audio verbatim. Return only the spoken words, in the language spoken. Do not summarize or add commentary.'
            },
            {
              inline_data: {
                mime_type: mimeType,
                data: toBase64(audio)
              }
            }
          ]
        }
      ]
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  });

  if (!response.ok) {
    const responseBody = await response.text();
    let detail = '';
    try {
      const errorResponse = JSON.parse(responseBody);
      detail = errorResponse.error?.message || '';
    } catch {
      detail = responseBody.slice(0, 400);
    }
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
    'Subject: Recording transcription',
    'MIME-Version: 1.0',
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: 8bit',
    '',
    'The recording transcription is attached as a Word document.',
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
  const to = validateEmailAddress(env.EMAIL_TO, 'EMAIL_TO');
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

function reportFailure(stage, error, env = {}) {
  const errorType = error instanceof Error ? error.name : 'UnknownError';
  let errorMessage = error instanceof Error
    ? error.message
    : String(error);
  for (const secret of [
    env.YEMOT_TOKEN,
    env.GEMINI_API_KEY,
    env.GMAIL_APP_PASSWORD
  ]) {
    if (typeof secret === 'string' && secret.length > 0) {
      errorMessage = errorMessage.split(secret).join('[REDACTED]');
    }
  }
  console.error(JSON.stringify({
    event: 'recording_job_failure',
    stage,
    errorType,
    errorMessage: errorMessage.slice(0, 500)
  }));
}

async function processRecording(job, env) {
  const extension = getExtension(job.recordingPath);
  const primaryCopyTask = copyRecording(
    job.sourcePath,
    `ivr2:2/ListAllInformation/${job.listAllInformationId}`,
    env.YEMOT_TOKEN
  ).then(
    () => ({ ok: true }),
    (error) => ({ ok: false, error })
  );

  const transcriptionTask = (async () => {
    let stage = 'download_recording';
    try {
      const { audio, mimeType } = await downloadRecording(
        job.sourcePath,
        job.recordingPath,
        env.YEMOT_TOKEN
      );
      stage = 'gemini_transcription';
      const transcript = await transcribeAudio(audio, mimeType, env);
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
    reportFailure('copy_to_list_all_information_folder', copyResult.error, env);
  }
  if (!transcriptionResult.ok) {
    reportFailure('transcribe_or_create_docx', transcriptionResult.error, env);
  }

  if (!copyResult.ok || !transcriptionResult.ok) {
    try {
      await copyRecording(
        job.sourcePath,
        `ivr2:9/${job.username}${job.timestamp}${extension}`,
        env.YEMOT_TOKEN
      );
      console.info(JSON.stringify({ event: 'recording_job_fallback_copy_completed' }));
    } catch (error) {
      reportFailure('fallback_copy_to_folder_9', error, env);
    }
  }

  if (!transcriptionResult.ok) {
    throw transcriptionResult.error;
  }

  try {
    await sendTranscriptEmail(job, transcriptionResult.document, env);
  } catch (error) {
    reportFailure('send_transcript_email', error, env);
    throw error;
  }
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
  if (!env.GEMINI_API_KEY) missing.push('GEMINI_API_KEY');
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
      reportFailure('enqueue_recording_job', error, env);
      return textResponse('Could not enqueue transcription request', 503);
    }

    return textResponse('id_list_message=f-ok');
  },

  async queue(batch, env) {
    for (const message of batch.messages) {
      try {
        await processRecording(message.body, env);
        message.ack();
      } catch (error) {
        reportFailure('queue_job_attempt', error, env);
        message.retry();
      }
    }
  }
};
