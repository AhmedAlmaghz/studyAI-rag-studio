export class AppError extends Error {
    constructor(
        message: string,
        public code: string,
        public statusCode: number = 500,
        public details?: Record<string, unknown>,
    ) {
        super(message);
        this.name = this.constructor.name;
    }
    toJSON() {
        return {
            code: this.code,
            message: this.message,
            statusCode: this.statusCode,
            details: this.details,
        };
    }
}

export class ValidationError extends AppError {
    constructor(m: string, d?: Record<string, unknown>) {
        super(m, "VALIDATION_ERROR", 400, d);
    }
}

export class NotFoundError extends AppError {
    constructor(resource: string, id?: string) {
        super(`${resource} not found${id ? `: ${id}` : ""}`, "NOT_FOUND", 404);
    }
}

export class ConflictError extends AppError {
    constructor(m: string, d?: Record<string, unknown>) {
        super(m, "CONFLICT", 409, d);
    }
}

export class UnauthorizedError extends AppError {
    constructor(m = "Unauthorized") {
        super(m, "UNAUTHORIZED", 401);
    }
}

export class ForbiddenError extends AppError {
    constructor(m = "Forbidden") {
        super(m, "FORBIDDEN", 403);
    }
}

export class ExternalServiceError extends AppError {
    constructor(service: string, m: string, d?: Record<string, unknown>) {
        super(`${service}: ${m}`, "EXTERNAL_SERVICE", 502, d);
    }
}