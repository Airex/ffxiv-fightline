namespace FightTimeLine.Hubs
{
     public class User
     {
          public string id { get; set; }
          public string name { get; set; }
          public bool owner { get; set; }
          // the editing session: stays the same when the client reconnects and gets a new id
          public string origin { get; set; }
     }
}