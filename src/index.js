const MAX_INLINE_AUDIO_BYTES = 18 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 60_000;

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

function parseRecordingPath(value) {
  const file = value;
  if (
    file.startsWith('/') ||
    file.includes('\\') ||
    /[\u0000-\u001f]/.test(file) ||
    file.split('/').some((part) => part === '.' || part === '..')
  ) {
    throw new Error('Invalid ApiFile path');
  }
  return file;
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

async function downloadRecording(recordingPath, token) {
  const response = await fetch(
    yemotApiUrl('DownloadFile', { path: `ivr2:${recordingPath}` }, token),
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

async function copyRecording(recordingPath, target, token) {
  const response = await fetch(
    yemotApiUrl('FileAction', {
      action: 'copy',
      what: `ivr2:${recordingPath}`,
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
    throw new Error(`Gemini returned HTTP ${response.status}`);
  }

  const result = await response.json();
  const transcript = result.candidates?.[0]?.content?.parts
    ?.map((part) => part.text || '')
    .join('')
    .trim();
  if (!transcript) {
    throw new Error('Gemini returned an empty transcription');
  }
  return transcript;
}

async function createWordDocument(transcript, username, timestamp) {
  const { AlignmentType, Document, HeadingLevel, Packer, Paragraph } = await import('docx');
  const document = new Document({
    sections: [
      {
        children: [
          new Paragraph({
            text: 'תמלול הקלטה',
            heading: HeadingLevel.HEADING_1,
            alignment: AlignmentType.RIGHT
          }),
          new Paragraph({
            text: `שם משתמש: ${username}`,
            alignment: AlignmentType.RIGHT
          }),
          new Paragraph({
            text: `זמן: ${timestamp}`,
            alignment: AlignmentType.RIGHT
          }),
          ...transcript.split(/\r?\n/).map((line) => new Paragraph({
            text: line || ' ',
            alignment: AlignmentType.RIGHT
          }))
        ]
      }
    ]
  });
  return Packer.toBuffer(document);
}

function reportFailure(stage, error) {
  const errorType = error instanceof Error ? error.name : 'UnknownError';
  console.error(JSON.stringify({ event: 'recording_job_failure', stage, errorType }));
}

async function processRecording(job, env) {
  const extension = getExtension(job.recordingPath);
  const primaryCopyTask = copyRecording(
    job.recordingPath,
    `ivr2:2/ListAllInformation/${job.listAllInformationId}`,
    env.YEMOT_TOKEN
  ).then(
    () => ({ ok: true }),
    (error) => ({ ok: false, error })
  );

  const transcriptionTask = (async () => {
    const { audio, mimeType } = await downloadRecording(job.recordingPath, env.YEMOT_TOKEN);
    const transcript = await transcribeAudio(audio, mimeType, env);
    const document = await createWordDocument(transcript, job.username, job.timestamp);
    const key = `transcripts/${job.username}_${job.listAllInformationId}/${job.username}_${job.timestamp}.docx`;
    await env.TRANSCRIPTS_BUCKET.put(key, document, {
      httpMetadata: {
        contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      },
      customMetadata: {
        username: job.username,
        listAllInformationId: job.listAllInformationId,
        timestamp: job.timestamp
      }
    });
    return { ok: true };
  })().then(
    (result) => result,
    (error) => ({ ok: false, error })
  );

  const [copyResult, transcriptionResult] = await Promise.all([
    primaryCopyTask,
    transcriptionTask
  ]);
  const failedStages = [];

  if (!copyResult.ok) {
    failedStages.push('copy_to_list_all_information_folder');
    reportFailure('copy_to_list_all_information_folder', copyResult.error);
  }
  if (!transcriptionResult.ok) {
    failedStages.push('transcribe_or_save_docx_to_r2');
    reportFailure('transcribe_or_save_docx_to_r2', transcriptionResult.error);
  }

  if (failedStages.length === 0) {
    console.info(JSON.stringify({ event: 'recording_job_completed' }));
    return;
  }

  try {
    await copyRecording(
      job.recordingPath,
      `ivr2:9/${job.username}${job.timestamp}${extension}`,
      env.YEMOT_TOKEN
    );
    console.info(JSON.stringify({ event: 'recording_job_fallback_copy_completed' }));
  } catch (error) {
    reportFailure('fallback_copy_to_folder_9', error);
  }

  throw new Error(`Recording job failed: ${failedStages.join(', ')}`);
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
  if (!env.TRANSCRIPTS_BUCKET) missing.push('TRANSCRIPTS_BUCKET R2 binding');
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
        recordingPath: parseRecordingPath(getSingleQueryValue(url.searchParams, 'ApiFile')),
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
        await processRecording(message.body, env);
        message.ack();
      } catch (error) {
        reportFailure('queue_job_attempt', error);
        message.retry();
      }
    }
  }
};
