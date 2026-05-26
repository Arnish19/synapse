import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    super({
      log: [
        { emit: 'event', level: 'query' },
        { emit: 'stdout', level: 'error' },
        { emit: 'stdout', level: 'warn' },
      ],
    });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
    this.logger.log('Database connected');

    // Soft-delete middleware — automatically filter deleted records
    // this.$use(async (params, next) => {
    //   const modelsWithSoftDelete = [
    //     'User',
    //     'Organization',
    //     'OrgMember',
    //     'Team',
    //     'Project',
    //     'Board',
    //     'List',
    //     'Card',
    //     'Channel',
    //     'Message',
    //     'File',
    //   ];

    //   if (!modelsWithSoftDelete.includes(params.model ?? '')) {
    //     return next(params);
    //   }

    //   // Redirect deletes → soft delete
    //   if (params.action === 'delete') {
    //     params.action = 'update';
    //     params.args.data = { deletedAt: new Date() };
    //   }
    //   if (params.action === 'deleteMany') {
    //     params.action = 'updateMany';
    //     params.args.data = { deletedAt: new Date() };
    //   }

    //   // Exclude soft-deleted records from reads
    //   const readActions = ['findUnique', 'findFirst', 'findMany', 'count'];
    //   if (readActions.includes(params.action)) {
    //     params.args = params.args ?? {};
    //     params.args.where = params.args.where ?? {};
    //     if (params.args.where.deletedAt === undefined) {
    //       params.args.where.deletedAt = null;
    //     }
    //   }

    //   return next(params);
    // });
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }

  /** Utility — strip soft-deleted filter for admin/restore queries */
  withDeleted() {
    return this.$extends({});
  }
}
