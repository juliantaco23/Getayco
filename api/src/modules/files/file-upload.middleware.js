import multer from 'multer';
import { validationError } from '../../lib/errors.js';
import { MAX_PHOTO_BYTES } from './file-limits.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_PHOTO_BYTES,
    files: 1,
    fields: 5,
    fieldSize: 1024,
  },
});

export function uploadSingleFile(request, response, next) {
  upload.single('archivo')(request, response, (error) => {
    if (!error) {
      next();
      return;
    }
    if (error instanceof multer.MulterError) {
      if (error.code === 'LIMIT_FILE_SIZE') {
        next(validationError({ archivo: 'El archivo supera el tamaño máximo permitido.' }));
        return;
      }
      next(
        validationError({
          archivo: 'Debes enviar un único archivo en el campo "archivo".',
        }),
      );
      return;
    }
    next(validationError({ archivo: 'No se pudo leer el archivo enviado.' }));
  });
}
