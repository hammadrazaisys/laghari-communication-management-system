import { NextFunction, Request, Response } from 'express';
import Joi from 'joi';

function validateTarget(target: 'body' | 'query' | 'params', schema: Joi.ObjectSchema) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const { error, value } = schema.validate(req[target], {
      abortEarly: false,
      allowUnknown: false,
      stripUnknown: false,
    });
    if (error) {
      next(error);
      return;
    }
    req[target] = value;
    next();
  };
}

export const validateBody = (schema: Joi.ObjectSchema) => validateTarget('body', schema);
export const validateQuery = (schema: Joi.ObjectSchema) => validateTarget('query', schema);
export const validateParams = (schema: Joi.ObjectSchema) => validateTarget('params', schema);
