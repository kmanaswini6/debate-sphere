import { Request, Response, NextFunction } from 'express';
import admin from 'firebase-admin';

// Must match the global Express Request.user augmentation in
// types/express.d.ts, otherwise TS2430 rejects this interface extension.
interface AuthenticatedRequest extends Request {
    user?: admin.auth.DecodedIdToken & { userId?: string };
}

const authenticateToken = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const token = req.headers['authorization']?.split(' ')[1];

    if (!token) return res.sendStatus(401); // Unauthorized

    admin.auth().verifyIdToken(token)
        .then((decodedToken) => {
            req.user = decodedToken;
            next();
        })
        .catch((error) => {
            console.error('Error verifying token:', error);
            res.sendStatus(403); // Forbidden
        });
};

export { AuthenticatedRequest, authenticateToken };