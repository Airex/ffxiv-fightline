import { Injectable, Output, EventEmitter, Inject } from "@angular/core";
import { HubConnection, HubConnectionBuilder, LogLevel, HubConnectionState } from "@microsoft/signalr";
import * as M from "../core/Models";
import * as Environment from "../environments/environment";

@Injectable()
export class FightHubService {

  constructor(@Inject("BASE_URL") private basePath: string) {

  }
  private hubConnection: HubConnection;
  private connectedUsers: M.IHubUser[] = [];
  // the fight this client has joined, to join it again after a reconnect
  private session: { fight: string; username: string };

  public get connected(): boolean {
    return this.hubConnection && this.hubConnection.state === HubConnectionState.Connected;
  }

  public get users(): M.IHubUser[] {
    return this.connectedUsers;
  }

  @Output() connectedChanged: EventEmitter<boolean> = new EventEmitter<boolean>();
  @Output() usersChanged: EventEmitter<any> = new EventEmitter<any>();

  sendCommand(fight: string, username: string, data: any) {
    if (this.connected) {
      const message = JSON.stringify(data);
      // console.log(`Message length = ${message.length}`);
      this.hubConnection.invoke("command", fight, username, message).catch((error) => {
        console.log(error);
      });
    }
  }

  private createConnection(): HubConnection {
    this.hubConnection = new HubConnectionBuilder()
      .configureLogging(LogLevel.Information)
      .withAutomaticReconnect()
      .withUrl(this.basePath + "fighthub")
      .build();

    const connection = this.hubConnection;
    connection.onreconnecting(() => this.connectedChanged.emit(false));
    connection.onreconnected(() => {
      this.connectedChanged.emit(true);
      // The server keeps fight groups by connection id and a reconnect gets a new one:
      // without joining again this client would send commands but receive none.
      if (this.session) {
        connection
          .invoke("connect", this.session.fight, this.session.username)
          .catch((error) => console.error(error));
      }
    });
    connection.onclose(() => this.connectedChanged.emit(false));

    return this.hubConnection;
  }

  disconnect(fight: string): Promise<void> {
    this.session = undefined;
    // keep the connection being closed: a new session may replace the field before this is done
    const connection = this.hubConnection;
    if (!connection || connection.state !== HubConnectionState.Connected) {
      return Promise.resolve();
    }
    return connection
      .invoke("disconnect", fight)
      .then(() => connection.stop())
      .then(() => {
        this.connectedChanged.emit(false);
        this.connectedUsers = [];
        this.usersChanged.emit();
      })
      .catch((error) => console.error(error));
  }

  startSession(fight: string, username: string, handlers: IStartSessionHandlers): Promise<string> {
    if (!Environment.environment.production || Environment.environment.skipHub ) { return Promise.resolve(""); }
    const connection = this.createConnection();
    this.attachHandlers(connection, handlers);

    return new Promise((resolve, reject) => {
      connection.start()
        .then((res) => {
          this.connectedChanged.emit(true);
          this.hubConnection
            .invoke("startSession", fight, username)
            .then((result) => {
              // console.log(result);
              this.session = { fight, username };
              resolve(result);
            })
            .catch(error => {
              this.connectedChanged.emit(false);
              console.error(error);
              reject(error);
            });
        })
        .catch((err) => {
          this.connectedChanged.emit(false);
          console.error(err);
          reject(err);
        });
    });
  }

  connect(fight: string, username: string, handlers: IConnectToSessionHandlers): Promise<any> {
    if (fight) {
      const connection = this.createConnection();
      this.attachHandlers(connection, handlers);

      return new Promise<any>((resolve, reject) => {
        connection.start()
          .then(() => {
            this.connectedChanged.emit(true);
            this.hubConnection.invoke("connect", fight, username)
              .then(() => {
                console.log("connected");
                this.session = { fight, username };
                resolve(null);
              })
              .catch((err) => {
                console.error(err);
                reject(err);
              });
          })
          .catch(err => {
            this.connectedChanged.emit(false);
            reject(err);
          });
      });

    }
    return Promise.resolve();
  }

  attachHandlers(connection: HubConnection, handlers: ISessionHandlers): void {
    connection.on("connected",
      (data: M.IHubUser) => {
        this.connectedUsers.push(data);
        this.usersChanged.emit();
        if (handlers && handlers.onConnected) {
          handlers.onConnected(data);
        }
      });
    connection.on("disconnected",
      (data: M.IHubUser) => {
        const index = this.connectedUsers.findIndex((it) => it.id === data.id);
        // splice(-1, 1) would drop the last user when this one is not in the list
        if (index >= 0) {
          this.connectedUsers.splice(index, 1);
        }
        this.usersChanged.emit();
        if (handlers && handlers.onDisconnected) {
          handlers.onDisconnected(data);
        }
      });
    connection.on("command",
      (data: M.IHubCommand) => {
        if (handlers && handlers.onCommand) {
          handlers.onCommand(data);
        }
      });
    connection.on("activeUsers",
      (data: M.IHubUser[]) => {
        if (handlers && handlers.onActiveUsers) {
          handlers.onActiveUsers(data);
        }
        this.connectedUsers = data;
        this.usersChanged.emit();
      });
  }
}

export interface IStartSessionHandlers extends ISessionHandlers {
  onSync?: () => any;
}

export interface IConnectToSessionHandlers extends ISessionHandlers {
  onDataSync?: (data: any) => void;
}

interface ISessionHandlers {
  onCommand?: (data: M.IHubCommand) => void;
  onConnected?: (data: M.IHubUser) => void;
  onDisconnected?: (data: M.IHubUser) => void;
  onActiveUsers?: (data: M.IHubUser[]) => void;
}
