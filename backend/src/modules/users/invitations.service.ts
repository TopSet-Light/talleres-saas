import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Invitation, Prisma } from '@prisma/client';
import { APP_CONFIG, AppConfig } from '../../config/app-config';
import { PrismaService } from '../../database/prisma.service';
import { MailService } from '../../mail/mail.service';
import { PRODUCT_NAME, renderEmail } from '../../mail/templates';
import { hashToken, newToken } from '../../common/tokens';
import { Access } from '../auth/access';
import {
  isUniqueViolation,
  rejectPasswordEqualToEmail,
  toMe,
} from '../auth/auth.service';
import { PasswordService } from '../auth/password.service';
import { SessionService } from '../auth/session.service';
import { AcceptInvitationDto, CreateInvitationDto } from './dto';

export const INVITATION_TTL_MS = 72 * 60 * 60 * 1000;

const ROLE_NAMES = {
  OWNER: 'Dueño/Administrador',
  RECEPTION: 'Recepción',
  MECHANIC: 'Mecánico',
} as const;
const INVALID = {
  statusCode: 400,
  code: 'INVALID_TOKEN',
  message:
    'La invitación no es válida, ya se usó o venció. Pedile al taller una nueva.',
};
// Mismo mensaje si el email existe en otro taller: quien invita no se entera (decisión 0001, punto 8).
const UNAVAILABLE = {
  statusCode: 409,
  code: 'INVITATION_UNAVAILABLE',
  message:
    'No se puede aceptar esta invitación con ese email. Consultá con el taller que te invitó.',
};

export function assertPending(
  invitation: Invitation | null,
  now: Date,
): asserts invitation is Invitation {
  if (!invitation || invitation.revokedAt)
    throw new BadRequestException(INVALID);
  if (invitation.usedAt)
    throw new BadRequestException({
      statusCode: 400,
      code: 'INVITATION_USED',
      message:
        'Si ya configuraste tu cuenta, iniciá sesión con tu método habitual.',
    });
  if (invitation.expiresAt <= now)
    throw new BadRequestException({
      statusCode: 400,
      code: 'INVITATION_EXPIRED',
      message:
        'Pedile a la persona administradora que te envíe una invitación nueva.',
    });
}

function toInvitation(invitation: Invitation) {
  return {
    id: invitation.id,
    email: invitation.email,
    role: invitation.role,
    createdAt: invitation.createdAt,
    expiresAt: invitation.expiresAt,
  };
}

// Crea la pertenencia y consume la invitación dentro de la transacción de alta.
export async function createInvitedMember(
  tx: Prisma.TransactionClient,
  invitation: Invitation,
  name: string,
  now: Date,
) {
  const user = await tx.user.create({
    data: { email: invitation.email, name },
  });
  await tx.membership.create({
    data: {
      workshopId: invitation.workshopId,
      userId: user.id,
      role: invitation.role,
    },
  });
  const used = await tx.invitation.updateMany({
    where: {
      id: invitation.id,
      usedAt: null,
      revokedAt: null,
      expiresAt: { gt: now },
    },
    data: { usedAt: now, acceptedById: user.id },
  });
  if (used.count !== 1) throw new BadRequestException(INVALID);
  return user;
}

@Injectable()
export class InvitationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly mail: MailService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async listPending(access: Access, now = new Date()) {
    const invitations = await this.prisma.invitation.findMany({
      where: {
        workshopId: access.workshopId,
        usedAt: null,
        revokedAt: null,
        expiresAt: { gt: now },
      },
      orderBy: { createdAt: 'desc' },
    });
    return invitations.map(toInvitation);
  }

  /** AUTH-03. Una invitación nueva al mismo email reemplaza a la pendiente. */
  async create(access: Access, dto: CreateInvitationDto, now = new Date()) {
    const member = await this.prisma.membership.findFirst({
      where: { workshopId: access.workshopId, user: { email: dto.email } },
    });
    if (member) {
      throw new ConflictException({
        statusCode: 409,
        code: 'ALREADY_MEMBER',
        message: 'Esa persona ya forma parte del taller.',
      });
    }
    const token = newToken();
    let invitation: Invitation;
    try {
      invitation = await this.prisma.$transaction(async (tx) => {
        await tx.invitation.updateMany({
          where: {
            workshopId: access.workshopId,
            email: dto.email,
            usedAt: null,
            revokedAt: null,
          },
          data: { revokedAt: now },
        });
        return tx.invitation.create({
          data: {
            workshopId: access.workshopId,
            invitedById: access.userId,
            email: dto.email,
            role: dto.role,
            tokenHash: hashToken(token),
            createdAt: now,
            expiresAt: new Date(now.getTime() + INVITATION_TTL_MS),
          },
        });
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      throw new ConflictException({
        statusCode: 409,
        code: 'CONCURRENT_INVITATION',
        message:
          'Se está creando otra invitación para ese email. Volvé a intentar.',
      });
    }
    const link = `${this.config.appUrl}/invitacion#token=${token}`;
    const emailSent = await this.mail.send({
      to: dto.email,
      subject: `Invitación a ${access.workshopName} · ${PRODUCT_NAME}`,
      ...renderEmail({
        title: `Te invitaron a ${access.workshopName}`,
        greeting: 'Hola:',
        intro: [
          `${access.name} te invitó a sumarte a ${access.workshopName} con el rol ${ROLE_NAMES[dto.role]}.`,
          'Al aceptar podés continuar con Google o elegir tu nombre y contraseña para ingresar al taller.',
        ],
        action: { label: 'Aceptar invitación', url: link },
        notes: [
          'La invitación vence en 72 horas y sirve una sola vez.',
          'Si no esperabas esta invitación, ignorá este mensaje.',
        ],
      }),
    });
    return { ...toInvitation(invitation), emailSent };
  }

  async revoke(access: Access, id: string, now = new Date()) {
    // El filtro por taller hace que un id ajeno responda igual que uno inexistente.
    const revoked = await this.prisma.invitation.updateMany({
      where: {
        id,
        workshopId: access.workshopId,
        usedAt: null,
        revokedAt: null,
      },
      data: { revokedAt: now },
    });
    if (revoked.count !== 1) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'No encontramos esa invitación pendiente.',
      });
    }
  }

  async preview(token: string, now = new Date()) {
    const invitation = await this.prisma.invitation.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { workshop: true },
    });
    assertPending(invitation, now);
    return {
      workshopName: invitation.workshop.name,
      email: invitation.email,
      role: invitation.role,
      expiresAt: invitation.expiresAt,
    };
  }

  /**
   * El taller y el rol salen de la invitación guardada, nunca del pedido.
   * Usuario, credencial, pertenencia y uso de la invitación forman una transacción.
   */
  async accept(dto: AcceptInvitationDto, now = new Date()) {
    const invitation = await this.prisma.invitation.findUnique({
      where: { tokenHash: hashToken(dto.token) },
    });
    assertPending(invitation, now);
    rejectPasswordEqualToEmail(dto.password, invitation.email);
    const passwordHash = await this.passwords.hash(dto.password);
    let session: { token: string; expiresAt: Date };
    try {
      session = await this.prisma.$transaction(async (tx) => {
        const user = await createInvitedMember(tx, invitation, dto.name, now);
        await tx.credential.create({
          data: { userId: user.id, passwordHash, emailVerifiedAt: now },
        });
        // La persona eligió su contraseña desde el enlace de su buzón: entra directo al taller.
        return this.sessions.issue(tx, user.id, now);
      });
    } catch (error) {
      if (isUniqueViolation(error) || error instanceof BadRequestException) {
        assertPending(
          await this.prisma.invitation.findUnique({
            where: { id: invitation.id },
          }),
          now,
        );
      }
      if (isUniqueViolation(error)) throw new ConflictException(UNAVAILABLE);
      throw error;
    }
    const access = await this.sessions.resolve(session.token, now);
    if (!access) throw new BadRequestException(INVALID);
    return { ...session, me: toMe(access) };
  }
}
