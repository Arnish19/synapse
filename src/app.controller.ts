import { Controller, Get } from '@nestjs/common';

@Controller()
export class AppController {
  @Get()
  getHello() {
    return {
      message: 'Synapse API running',
    };
  }

  @Get('protected')
  getProtected() {
    return {
      message: 'Protected route works',
    };
  }
}